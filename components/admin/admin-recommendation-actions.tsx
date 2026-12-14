"use client";
import {useAdminBusinessEnvironment} from "./admin-business-environment";

/**
 * MBY Consulting - Administrative moderation controls.
 *
 * Explicit human confirmation.
 * No automatic mutation retry.
 * No browser persistence.
 */

import {
  useEffect,
  useRef,
  useState,
} from "react";

import AdminConfirmationDialog from "./admin-confirmation-dialog";

import type {
  RecommendationDetail,
} from "@/lib/admin/admin-recommendation-detail-contract";

import {
  REJECTION_REASONS,
  parseModerationRequest,
  type ModerationRequest,
  parsePublicationPreview,
  type ModerationAction,
  type RejectionReason,
  type PublicationPreview,
} from "@/lib/admin/admin-recommendation-moderation-contract";

import type {
  Language,
} from "@/lib/admin/preferences";

const reasonLabels: Record<
  RejectionReason,
  { fr: string; en: string }
> = {
  identity_not_verified: {
    fr: "Identité non vérifiée",
    en: "Identity not verified",
  },
  linkedin_not_verified: {
    fr: "Profil LinkedIn non vérifié",
    en: "LinkedIn not verified",
  },
  relationship_not_verified: {
    fr: "Relation professionnelle non vérifiée",
    en: "Professional relationship not verified",
  },
  content_not_accepted: {
    fr: "Contenu non accepté",
    en: "Content not accepted",
  },
  publication_consent_missing: {
    fr: "Consentement de publication manquant",
    en: "Publication consent missing",
  },
  duplicate_submission: {
    fr: "Soumission en double",
    en: "Duplicate submission",
  },
  other: {
    fr: "Autre motif",
    en: "Other reason",
  },
};

type Props = {
  data: RecommendationDetail;
  language: Language;
  onChanged: () => void;
};

export default function AdminRecommendationActions({
  data,
  language,
  onChanged,
}: Props) {

  const environment=useAdminBusinessEnvironment();
 const fr = language === "fr";

  const submission = data.submission;

  const [checks, setChecks] =
    useState([false, false, false]);

  const [reason, setReason] =
    useState<RejectionReason | "">("");

  const [preview, setPreview] =
    useState<PublicationPreview | null>(null);

  const [previewConfirmed, setPreviewConfirmed] =
    useState(false);

  const [busy, setBusy] =
    useState(false);

  const [message, setMessage] =
    useState("");

  const [blocked, setBlocked] =
    useState(false);

  const [confirmation, setConfirmation] =
    useState<ModerationRequest | null>(null);
  const confirmationRef = useRef<ModerationRequest | null>(null);

  const running = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {

    mounted.current = true;

    return () => {
      mounted.current = false;
    };

  }, []);

  async function request(
    endpoint: "preview" | "moderate",
    body: object
  ) {

    const response = await fetch(
      "/admin/api/recommendations/" + endpoint + "/",
      {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      }
    );

    const result: unknown = await response.json();

    if (
      !result ||
      typeof result !== "object" ||
      !("code" in result) ||
      typeof result.code !== "string"
    ) {
      throw new Error("Unexpected operation response");
    }

    return {
      status: response.status,
      result,
      code: result.code,
    };

  }

  function handleFailure(code: string) {

    if (code === "INVALID_REQUEST") {

      setBlocked(true);

      setMessage(
        fr
          ? "Les paramètres de l'action ont été refusés par l'application. Actualisez le dossier avant de poursuivre."
          : "The operation parameters were rejected by the application. Refresh the record before continuing."
      );

      return;

    }

    if (code === "DATABASE_VALIDATION_REJECTED") {

      setBlocked(true);

      setMessage(
        fr
          ? "Les paramètres de l'action ont été refusés par PostgreSQL. Actualisez le dossier avant de poursuivre."
          : "The operation parameters were rejected by PostgreSQL. Refresh the record before continuing."
      );

      return;

    }

    if (code === "SESSION_DENIED") {

      window.location.replace(
        "/admin/login/?lang=" + language
      );

      return;

    }

    if (code === "SESSION_REVALIDATION_REQUIRED") {

      window.location.replace(
        "/admin/session/recover/?lang=" + language
      );

      return;

    }

    if (
      code === "RECENT_MFA_REQUIRED" ||
      code === "AUTHORIZATION_REVALIDATION_REQUIRED"
    ) {

      setBlocked(true);

      setMessage(
        fr
          ? "Une nouvelle authentification MFA est nécessaire. Déconnectez-vous puis reconnectez-vous."
          : "Recent MFA authentication is required. Sign out and sign in again."
      );

      return;

    }

    if (
      code === "RECOMMENDATION_CONFLICT" ||
      code === "PREVIEW_CHANGED"
    ) {

      setBlocked(true);
      setPreview(null);
      setPreviewConfirmed(false);

      setMessage(
        fr
          ? "Le dossier ou la prévisualisation a changé. Actualisez la fiche avant de poursuivre."
          : "The record or preview has changed. Refresh the detail before continuing."
      );

      return;

    }

    if (code === "PERMISSION_DENIED") {

      setMessage(
        fr
          ? "Permission administrative insuffisante."
          : "Insufficient administrative permission."
      );

      return;

    }

    if (
      code === "PUBLICATION_NOT_ELIGIBLE" ||
      code === "BUSINESS_OPERATION_REJECTED"
    ) {

      setMessage(
        fr
          ? "Opération refusée par les règles métier. Vérifiez le statut, les consentements et les échéances."
          : "Operation rejected by business rules. Check status, consents and deadlines."
      );

      return;

    }

    setBlocked(true);

    setMessage(
      fr
        ? "Résultat non confirmé. Actualisez le dossier avant toute nouvelle opération."
        : "Result not confirmed. Refresh the record before another operation."
    );

  }

  async function loadPreview() {

    if (running.current || blocked || confirmationRef.current) return;

    running.current = true;
    setBusy(true);
    setMessage("");
    setPreview(null);
    setPreviewConfirmed(false);

    try {

      const response = await request(
        "preview",
        { submissionId: submission.id }
      );

      if (!mounted.current) return;

      if (
        response.status !== 200 ||
        response.code !== "PUBLICATION_PREVIEW_READY" ||
        !("preview" in response.result)
      ) {

        handleFailure(response.code);
        return;

      }

      const value = parsePublicationPreview(
        response.result.preview
      );

      if (value.submissionId !== submission.id) {
        throw new Error("Preview mismatch");
      }

      setPreview(value);

    } catch {

      if (mounted.current) {

        setMessage(
          fr
            ? "Prévisualisation indisponible."
            : "Preview unavailable."
        );

      }

    } finally {

      running.current = false;

      if (mounted.current) setBusy(false);

    }

  }

  // Capture exactly the request reviewed by the administrator.
  function moderate(action: ModerationAction) {
    if (running.current || blocked || confirmationRef.current) return;
    if (action === "approve" && !checks.every(Boolean)) return;
    if (action === "reject" && !reason) return;
    if (action === "publish" && (!preview || !previewConfirmed)) return;

    const input = parseModerationRequest({
      submissionId: submission.id,
      action,
      expectedStatus: submission.status,
      expectedUpdatedAt: submission.updatedAt,
      confirmed: true,
      checks: action === "approve" ? {
        identityVerified: true,
        linkedinVerified: true,
        contentReviewed: true,
      } : {},
      reason: action === "reject" ? reason : null,
      previewFingerprint: action === "publish" ? preview?.previewFingerprint : null,
    });
    if (!input) {
      handleFailure("INVALID_REQUEST");
      return;
    }
    confirmationRef.current = input;
    setConfirmation(input);
  }

  function cancelConfirmation() {
    confirmationRef.current = null;
    setConfirmation(null);
  }

  // Only the modal's explicit confirmation can reach the write endpoint.
  async function executeModeration(input: ModerationRequest) {
    if (confirmationRef.current !== input) return;
    cancelConfirmation();
    if (running.current || blocked || !mounted.current) return;
    if (
      submission.id !== input.submissionId ||
      submission.status !== input.expectedStatus ||
      submission.updatedAt !== input.expectedUpdatedAt ||
      (input.action === "approve" && !checks.every(Boolean)) ||
      (input.action === "reject" && reason !== input.reason) ||
      (input.action === "publish" && (!previewConfirmed ||
        preview?.previewFingerprint !== input.previewFingerprint))
    ) {
      handleFailure("RECOMMENDATION_CONFLICT");
      return;
    }

    running.current = true;
    setBusy(true);
    setMessage("");

    try {

      const response = await request("moderate", input);

      if (!mounted.current) return;

      if (
        response.status === 200 &&
        response.code === "MODERATION_COMPLETED"
      ) {

        setBlocked(true);
        onChanged();
        return;

      }

      handleFailure(response.code);

    } catch {

      if (mounted.current) {

        setBlocked(true);

        setMessage(
          fr
            ? "Résultat de l'opération non confirmé. Actualisez la fiche. Ne renvoyez pas automatiquement l'action."
            : "Operation outcome not confirmed. Refresh the detail. Do not automatically retry."
        );

      }

    } finally {

      running.current = false;

      if (mounted.current) setBusy(false);

    }

  }

  const disabled = busy || blocked || confirmation !== null;

  const terminal =
    submission.status === "rejected" ||
    submission.status === "withdrawn";

  const verificationLabels = fr
    ? [
        "Identité de l'auteur vérifiée",
        "Profil LinkedIn vérifié",
        "Contenu de la recommandation examiné",
      ]
    : [
        "Author identity verified",
        "LinkedIn profile verified",
        "Recommendation content reviewed",
      ];

  const authorName = submission.authorName;
  const statusLabels = {
    pending: fr ? "En attente" : "Pending",
    under_review: fr ? "En cours d'examen" : "Under review",
    approved: fr ? "Approuvée" : "Approved",
    published: fr ? "Publiée" : "Published",
    rejected: fr ? "Rejetée" : "Rejected",
    withdrawn: fr ? "Retirée" : "Withdrawn",
  };
  const targetStatuses = {
    start_review: "under_review", approve: "approved", reject: "rejected",
    publish: "published", withdraw: "withdrawn",
  } as const;
  const terminalWarning = fr ? "Cette action est irréversible depuis le dashboard." : "This action cannot be reversed from the dashboard.";
  const retentionNotice = fr
    ? "Un délai de conservation de 30 jours sera appliqué, sous réserve des règles de gel de conservation."
    : "A 30-day retention period will apply, subject to retention hold rules.";
  const copies = {
    start_review: {
      title: fr ? "Confirmer le début de l'examen" : "Confirm start of review",
      description: fr ? "Commencer l'examen de cette recommandation ?" : "Start reviewing this recommendation?",
      consequences: [fr ? "Le dossier sera placé en cours d'examen." : "The record will move to under review."],
      warning: fr ? "Aucune publication ne sera effectuée." : "Nothing will be published.",
      confirmLabel: fr ? "Commencer l'examen" : "Start review",
    },
    approve: {
      title: fr ? "Confirmer l'approbation" : "Confirm approval",
      description: fr ? "Confirmez-vous les vérifications et l'approbation de cette recommandation ?" : "Confirm the checks and approval of this recommendation?",
      consequences: verificationLabels,
      warning: fr ? "L'approbation ne publie pas la recommandation." : "Approval does not publish the recommendation.",
      confirmLabel: fr ? "Confirmer l'approbation" : "Confirm approval",
    },
    publish: {
      title: fr ? `Confirmer la publication ${environment === "test" ? "Test" : "Production"}` : `Confirm ${environment === "test" ? "TEST" : "PRODUCTION"} publication`,
      description: fr ? `Publier les informations prévisualisées dans Supabase ${environment === "test" ? "Test" : "Production"} ?` : `Publish the previewed information in Supabase ${environment === "test" ? "TEST" : "PRODUCTION"}?`,
      consequences: [fr ? "Seules les informations autorisées et prévisualisées seront publiées." : "Only authorized, previewed information will be published."],
      warning: environment === "production" ? (fr ? "Publication réelle sur le site public : un événement de notification sera mis en file. Vérifiez le dossier avant de confirmer." : "Live public publication: a notification event will be queued. Verify the record before confirming.") : (fr ? "Vérifiez le dossier et la prévisualisation avant de confirmer." : "Check the record and preview before confirming."),
      confirmLabel: fr ? `Confirmer la publication ${environment === "test" ? "Test" : "Production"}` : `Confirm ${environment === "test" ? "TEST" : "PRODUCTION"} publication`,
    },
    reject: {
      title: fr ? "Confirmer le rejet" : "Confirm rejection",
      description: fr ? "Êtes-vous sûr de vouloir rejeter cette recommandation ?" : "Are you sure you want to reject this recommendation?",
      consequences: [fr ? "Le dossier ne pourra plus être publié depuis le dashboard. Le motif sera enregistré dans l'historique." : "The record can no longer be published from the dashboard. The reason will be recorded in the history.", retentionNotice],
      warning: terminalWarning,
      confirmLabel: fr ? "Confirmer le rejet" : "Confirm rejection",
    },
    withdraw: {
      title: fr ? "Confirmer le retrait" : "Confirm withdrawal",
      description: fr ? "Êtes-vous sûr de vouloir retirer cette recommandation ?" : "Are you sure you want to withdraw this recommendation?",
      consequences: [submission.status === "published"
        ? (fr ? "La recommandation ne sera plus publiée dans cet environnement." : "The recommendation will no longer be published in this environment.")
        : (fr ? "Le dossier ne pourra plus être publié depuis le dashboard." : "The record can no longer be published from the dashboard."), retentionNotice,
        fr ? "Le retrait sera enregistré dans l'historique administratif." : "The withdrawal will be recorded in the administrative history."],
      warning: environment === "production" && submission.status === "published" ? (fr ? "Retrait du site public et mise en file d’un événement de notification. " : "Removal from public site and queuing of a notification event. ") + terminalWarning : terminalWarning,
      confirmLabel: fr ? "Confirmer le retrait" : "Confirm withdrawal",
    },
  };
  const dialogCopy = confirmation ? copies[confirmation.action] : null;
  const dialogDetails = confirmation ? [
    { label: fr ? "Recommandation concernée" : "Recommendation", value: authorName },
    { label: fr ? "Changement de statut" : "Status change", value: statusLabels[confirmation.expectedStatus] + " → " + statusLabels[targetStatuses[confirmation.action]] },
    ...(confirmation.reason ? [{ label: fr ? "Motif du rejet" : "Rejection reason", value: reasonLabels[confirmation.reason][language] }] : []),
  ] : [];

  return (
    <article className="adm-card adm-moderation">

      {confirmation && dialogCopy && (
        <AdminConfirmationDialog
          key={confirmation.submissionId + ":" + confirmation.action}
          tone={confirmation.action === "reject" || confirmation.action === "withdraw" ? "danger" : "primary"}
          title={dialogCopy.title}
          description={dialogCopy.description}
          details={dialogDetails}
          consequences={dialogCopy.consequences}
          warning={dialogCopy.warning}
          cancelLabel={fr ? "Annuler" : "Cancel"}
          confirmLabel={dialogCopy.confirmLabel}
          closeLabel={fr ? "Fermer" : "Close"}
          onCancel={cancelConfirmation}
          onConfirm={() => void executeModeration(confirmation)}
        />
      )}

      <h2>
        {fr
          ? "Actions administratives"
          : "Administrative actions"}
      </h2>

      <p className="adm-rec-notice">
        {fr
          ? "Toute modification exige une authentification MFA datant de moins de cinq minutes."
          : "Every modification requires MFA authentication within the last five minutes."}
      </p>

      {busy && (
        <p role="status">
          {fr
            ? "Traitement en cours..."
            : "Processing..."}
        </p>
      )}

      {message && (
        <p role="alert" className="adm-rec-error">
          {message}
        </p>
      )}

      {submission.status === "pending" && (

        <button
          type="button"
          className="adm-rec-button adm-rec-primary"
          disabled={disabled}
          onClick={() => void moderate("start_review")}
        >
          {fr
            ? "Commencer l'examen"
            : "Start review"}
        </button>

      )}

      {submission.status === "under_review" && (

        <>

          <fieldset disabled={disabled}>

            <legend>
              {fr
                ? "Vérifications manuelles"
                : "Manual verification"}
            </legend>

            {verificationLabels.map((label, index) => (

              <label
                className="adm-moderation-check"
                key={index}
              >
                <input
                  type="checkbox"
                  checked={checks[index]}
                  onChange={event => {

                    const checked =
                      event.target.checked;

                    setChecks(previous =>
                      previous.map((value, i) =>
                        i === index
                          ? checked
                          : value
                      )
                    );

                  }}
                />

                {label}

              </label>

            ))}

            <button
              type="button"
              className="adm-rec-button adm-rec-primary"
              disabled={
                disabled ||
                !checks.every(Boolean)
              }
              onClick={() => void moderate("approve")}
            >
              {fr ? "Approuver" : "Approve"}
            </button>

          </fieldset>

          <fieldset disabled={disabled}>

            <legend>
              {fr
                ? "Rejet de la recommandation"
                : "Recommendation rejection"}
            </legend>

            <label htmlFor="adm-rejection-reason">
              {fr ? "Motif de rejet" : "Rejection reason"}
            </label>

            <select
              id="adm-rejection-reason"
              value={reason}
              onChange={event =>
                setReason(
                  event.target.value as
                    RejectionReason | ""
                )
              }
            >

              <option value="">
                {fr
                  ? "Sélectionner un motif"
                  : "Select a reason"}
              </option>

              {REJECTION_REASONS.map(code => (
                <option value={code} key={code}>
                  {reasonLabels[code][language]}
                </option>
              ))}

            </select>

            <div className="adm-rec-filter-actions">
            <button type="button" className="adm-rec-button" disabled={disabled || !reason} onClick={()=>setReason("")}>{fr ? "Annuler la sélection" : "Clear selection"}</button>
            <button
              type="button"
              className="adm-rec-button adm-moderation-danger"
              disabled={disabled || !reason}
              onClick={() => void moderate("reject")}
            >
              {fr ? "Rejeter" : "Reject"}
            </button>
            </div>

          </fieldset>

        </>

      )}

      {submission.status === "approved" && (

        <>

          <button
            type="button"
            className="adm-rec-button"
            disabled={disabled}
            onClick={() => void loadPreview()}
          >
            {fr
              ? "Prévisualiser la publication"
              : "Preview publication"}
          </button>

          {preview && (

            <section className="adm-publication-preview">

              <h3>
                {fr
                  ? "Prévisualisation des données publiques"
                  : "Public data preview"}
              </h3>

              <p className="adm-detail-meta">
                {fr
                  ? "Informations autorisées uniquement"
                  : "Authorized information only"}
              </p>

              <strong>{preview.displayName}</strong>

              <p>{preview.displayRole}</p>

              {preview.displayOrganization && (
                <p>{preview.displayOrganization}</p>
              )}

              {preview.displayIndustrySector && (
                <p>{preview.displayIndustrySector}</p>
              )}

              {preview.displayRelationshipFr && (
                <p>{preview.displayRelationshipFr}</p>
              )}

              {preview.displayRelationshipEn && (
                <p>{preview.displayRelationshipEn}</p>
              )}

              <blockquote className="adm-detail-quote">
                {preview.quote}
              </blockquote>

              <p>
                {fr ? "Langue originale : " : "Original language: "}
                {preview.language.toUpperCase()}
              </p>

              <a
                href={preview.linkedinUrl}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
              >
                LinkedIn ↗
              </a>

              <label className="adm-moderation-check">

                <input
                  type="checkbox"
                  checked={previewConfirmed}
                  disabled={disabled}
                  onChange={event =>
                    setPreviewConfirmed(
                      event.target.checked
                    )
                  }
                />

                {fr
                  ? "Je confirme avoir vérifié les informations de cette prévisualisation."
                  : "I confirm that I reviewed this publication preview."}

              </label>

              <button
                type="button"
                className="adm-rec-button adm-rec-primary"
                disabled={
                  disabled ||
                  !previewConfirmed
                }
                onClick={() => void moderate("publish")}
              >
                {fr
                  ? `Publier la recommandation ${environment === "test" ? "Test" : "Production"}`
                  : `Publish ${environment === "test" ? "TEST" : "PRODUCTION"} recommendation`}
              </button>

            </section>

          )}

        </>

      )}

      {submission.status === "published" && (

        <p>
          {fr
            ? `Cette recommandation possède le statut Publiée dans Supabase ${environment === "test" ? "Test" : "Production"}.`
            : `This recommendation has Published status in Supabase ${environment === "test" ? "TEST" : "PRODUCTION"}.`}
        </p>

      )}

      {!terminal && (

        <div className="adm-moderation-withdraw">

          <button
            type="button"
            className="adm-rec-button adm-moderation-danger"
            disabled={disabled}
            onClick={() => moderate("withdraw")}
          >
            {fr
              ? "Retirer la recommandation"
              : "Withdraw recommendation"}
          </button>

        </div>

      )}

      {terminal && (

        <p>
          {fr
            ? "Dossier terminal — consultation uniquement."
            : "Terminal record — read only."}
        </p>

      )}

      {blocked && (

        <button
          type="button"
          className="adm-rec-button"
          disabled={busy}
          onClick={onChanged}
        >
          {fr
            ? "Actualiser le dossier"
            : "Refresh record"}
        </button>

      )}

    </article>
  );

}
