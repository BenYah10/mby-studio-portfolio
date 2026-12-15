"use client";
import {useAdminBusinessEnvironment} from "./admin-business-environment";

/**
 * MBY Consulting - Recommendation detail workspace.
 *
 * Private TEST data, read-only.
 * Original recommendation preserved.
 * Consent evidence is displayed without modification.
 * No browser persistence.
 */

import {
  useEffect,
  useState,
} from "react";

import {
  formatDate,
  type Language,
  type Zone,
} from "@/lib/admin/preferences";

import {
  parseRecommendationDetail,
  type RecommendationDetail,
} from "@/lib/admin/admin-recommendation-detail-contract";

import AdminRecommendationActions from "./admin-recommendation-actions";

type Props = {
  submissionId: string;
  language: Language;
  zone: Zone;
  onBack: () => void;
  onChanged: () => void;
};

type Result = {
  data: RecommendationDetail | null;
  error: string | null;
};

const labels: Record<
  string,
  { fr: string; en: string }
> = {

  pending: {
    fr: "En attente",
    en: "Pending",
  },

  under_review: {
    fr: "En cours d'examen",
    en: "Under review",
  },

  approved: {
    fr: "Approuvée",
    en: "Approved",
  },

  published: {
    fr: "Publiée",
    en: "Published",
  },

  rejected: {
    fr: "Rejetée",
    en: "Rejected",
  },

  withdrawn: {
    fr: "Retirée",
    en: "Withdrawn",
  },

  authenticity: {
    fr: "Authenticité",
    en: "Authenticity",
  },

  private_processing: {
    fr: "Traitement privé",
    en: "Private processing",
  },

  publish_quote: {
    fr: "Publication du texte",
    en: "Quote publication",
  },

  publish_identity: {
    fr: "Publication de l'identité",
    en: "Identity publication",
  },

  publish_role: {
    fr: "Publication de la fonction",
    en: "Role publication",
  },

  publish_organization: {
    fr: "Publication de l'organisation",
    en: "Organization publication",
  },

  publish_industry_sector: {
    fr: "Publication du secteur",
    en: "Industry publication",
  },

  publish_relationship_fr: {
    fr: "Publication de la relation (FR)",
    en: "Relationship publication (FR)",
  },

  publish_relationship_en: {
    fr: "Publication de la relation (EN)",
    en: "Relationship publication (EN)",
  },

  publish_linkedin: {
    fr: "Publication du profil LinkedIn",
    en: "LinkedIn publication",
  },

  start_review: {
    fr: "Début de l'examen",
    en: "Review started",
  },

  identity_verified: {
    fr: "Identité vérifiée",
    en: "Identity verified",
  },

  approve: {
    fr: "Approbation",
    en: "Approval",
  },

  reject: {
    fr: "Rejet",
    en: "Rejection",
  },

  publish: {
    fr: "Publication",
    en: "Publication",
  },

  withdraw: {
    fr: "Retrait",
    en: "Withdrawal",
  },

  original: {
    fr: "Original",
    en: "Original",
  },

  translation: {
    fr: "Traduction",
    en: "Translation",
  },

};

const expectedConsents = [
  "authenticity",
  "private_processing",
  "publish_quote",
  "publish_identity",
  "publish_role",
  "publish_organization",
  "publish_industry_sector",
  "publish_relationship_fr",
  "publish_relationship_en",
  "publish_linkedin",
];

// Current publication requirements; historical evidence is never modified.
const requiredConsents = ["authenticity", "private_processing", "publish_quote", "publish_identity", "publish_role", "publish_linkedin"];
function localized(
  code: string,
  language: Language
): string {

  return labels[code]?.[language] ?? code;

}

function Field({
  label,
  value,
}: {
  label: string;
  value: string | number | null;
}) {

  return (
    <div className="adm-detail-field">
      <dt>{label}</dt>
      <dd>{value ?? "—"}</dd>
    </div>
  );

}

function safeLinkedIn(value: string | null) {

  return (
    typeof value === "string" &&
    /^https:\/\/www\.linkedin\.com\/in\/[A-Za-z0-9][A-Za-z0-9._-]{1,99}$/
      .test(value)
  );

}

export default function AdminRecommendationDetail({
  submissionId,
  language,
  zone,
  onBack,
  onChanged,
}: Props) {

  const [result, setResult] =
    useState<Result | null>(null);

  const [revision, setRevision] =
    useState(0);

  const environment=useAdminBusinessEnvironment();
 const fr = language === "fr";

  useEffect(() => {

    const controller = new AbortController();

    let disposed = false;

    async function load() {

      try {

        const response = await fetch(
          "/admin/api/recommendations/detail/",
          {
            method: "POST",
            credentials: "same-origin",
            cache: "no-store",
            redirect: "error",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              submissionId,
            }),
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(30_000),
            ]),
          }
        );

        if (disposed) return;

        if (response.status === 401) {

          window.location.replace(
            "/admin/login/?lang=" + language
          );

          return;

        }

        if (response.status === 409) {

          window.location.replace(
            "/admin/session/recover/?lang=" + language
          );

          return;

        }

        if (
          response.status === 403 ||
          response.status === 404
        ) {

          setResult({
            data: null,
            error: response.status === 403
              ? "PERMISSION_DENIED"
              : "NOT_FOUND",
          });

          return;

        }

        if (!response.ok) {
          throw new Error("Detail unavailable");
        }

        const value: unknown =
          await response.json();

        if (disposed) return;

        if (
          !value ||
          typeof value !== "object" ||
          !("code" in value) ||
          value.code !==
            "RECOMMENDATION_DETAIL_READY" ||
          !("detail" in value)
        ) {
          throw new Error("Invalid detail envelope");
        }

        const data =
          parseRecommendationDetail(
            value.detail, environment
          );

        if (
          data.submission.id.toLowerCase() !==
            submissionId.toLowerCase()
        ) {
          throw new Error("Submission mismatch");
        }

        setResult({
          data,
          error: null,
        });

      } catch {

        if (disposed) return;

        setResult({
          data: null,
          error: "SERVICE_UNAVAILABLE",
        });

      }

    }

    void load();

    return () => {

      disposed = true;
      controller.abort();

    };

  }, [submissionId, language, revision, environment]);

  function date(value: string | null) {

    return value === null
      ? "—"
      : formatDate(value, language, zone);

  }

  function reload() {

    setResult(null);
    setRevision(previous => previous + 1);

  }

  const data = result?.data ?? null;
  const submission = data?.submission;

  const originalVersions =
    data?.versions.filter(
      version => version.versionType === "original"
    ) ?? [];

  const original =
    originalVersions.length === 1
      ? originalVersions[0]
      : null;

  const consentInventoryComplete =
    data !== null &&
    data.consents.length ===
      expectedConsents.length &&
    expectedConsents.every(type =>
      data.consents.filter(
        consent => consent.type === type
      ).length === 1
    );

  const missingRequired = requiredConsents.filter(type => {
    const matches = data?.consents.filter(c => c.type === type) ?? [];
    return matches.length !== 1 || !matches[0].granted || (type === "publish_quote" && (!original || matches[0].versionId !== original.id));
  });
  const missingOptional = expectedConsents.filter(type => !requiredConsents.includes(type) && !data?.consents.some(c => c.type === type));
  const publicationProtected = submission?.status === "published" || !!data?.publications.some(p => (p.status === "published" || p.status === "active") && p.unpublishedAt === null);
  return (
    <section className="adm-detail-workspace">

      <div className="adm-detail-toolbar">

        <button
          type="button"
          className="adm-rec-button"
          onClick={onBack}
        >
          {fr
            ? "← Retour à la liste"
            : "← Back to list"}
        </button>

        <button
          type="button"
          className="adm-rec-button"
          onClick={reload}
          disabled={result === null}
        >
          {fr ? "Actualiser" : "Refresh"}
        </button>

      </div>

      {!result && (
        <article className="adm-card">
          <p role="status">
            {fr
              ? "Chargement de la recommandation..."
              : "Loading recommendation..."}
          </p>
        </article>
      )}

      {result?.error && (
        <article className="adm-card">
          <p role="alert" className="adm-rec-error">
            {result.error === "PERMISSION_DENIED"
              ? fr
                ? "Permission insuffisante."
                : "Insufficient permission."
              : result.error === "NOT_FOUND"
                ? fr
                  ? "Recommandation introuvable."
                  : "Recommendation not found."
                : fr
                  ? "Dossier temporairement indisponible."
                  : "Detail temporarily unavailable."}
          </p>
        </article>
      )}

      {data && submission && (

        <>

          <article className="adm-card">

            <div className="adm-detail-heading">

              <div>

                <h2>{submission.authorName}</h2>

                <p>
                  {submission.professionalRole}
                </p>

              </div>

              <span
                className={
                  "adm-rec-status adm-rec-" +
                  submission.status
                }
              >
                {localized(
                  submission.status,
                  language
                )}
              </span>

            </div>

            <p className="adm-detail-private">
              {fr
                ? "Informations privées — ne pas assimiler aux données publiées."
                : "Private information — not equivalent to published data."}
            </p>

            <dl className="adm-detail-grid">

              <Field
                label={fr ? "Organisation" : "Organization"}
                value={submission.organizationName}
              />

              <Field
                label={fr ? "Secteur" : "Industry"}
                value={submission.industrySector}
              />

              <Field
                label={fr ? "Langue originale" : "Original language"}
                value={submission.language.toUpperCase()}
              />

              <Field
                label={fr ? "Date de réception" : "Received"}
                value={date(submission.createdAt)}
              />

              <Field
                label={fr ? "Dernière modification" : "Last updated"}
                value={date(submission.updatedAt)}
              />

              <Field
                label={fr ? "Relation professionnelle" : "Professional relationship"}
                value={submission.professionalRelationship}
              />

            </dl>

            <div className="adm-detail-field">

              <strong>LinkedIn</strong>

              {safeLinkedIn(submission.linkedinUrl) &&
                submission.linkedinUrl ? (

                  <a
                    href={submission.linkedinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    referrerPolicy="no-referrer"
                  >
                    {fr
                      ? "Consulter le profil ↗"
                      : "Open profile ↗"}
                  </a>

                ) : (

                  <span>
                    {fr
                      ? "Profil absent ou non conforme."
                      : "Missing or invalid profile."}
                  </span>

                )}

            </div>

          </article>

          <article className="adm-card">

            <h2>
              {fr
                ? "Texte original et versions"
                : "Original text and versions"}
            </h2>

            {original ? (

              <>

                <p className="adm-detail-meta">

                  {fr ? "Version" : "Version"}
                  {" "}{original.versionNumber}
                  {" — "}
                  {original.language.toUpperCase()}
                  {" — "}
                  {date(original.createdAt)}

                </p>

                <blockquote className="adm-detail-quote">
                  {original.content}
                </blockquote>

              </>

            ) : (

              <p className="adm-rec-error">
                {fr
                  ? "Version originale absente ou ambiguë."
                  : "Missing or ambiguous original version."}
              </p>

            )}

            {data.versions
              .filter(version =>
                version.id !== original?.id
              )
              .map(version => (

                <details
                  key={version.id}
                  className="adm-detail-evidence"
                >

                  <summary>

                    {localized(
                      version.versionType,
                      language
                    )}

                    {" — "}

                    {version.versionNumber}

                    {" — "}

                    {version.language.toUpperCase()}

                  </summary>

                  <p className="adm-detail-quote">
                    {version.content}
                  </p>

                </details>

              ))}

          </article>

          <article className="adm-card">

            <h2>
              {fr
                ? "Consentements enregistrés"
                : "Recorded consents"}
            </h2>

            <p className="adm-detail-meta">

              {data.consents.filter(
                consent => consent.granted
              ).length}

              {" / "}

              {data.consents.length}

              {fr
                ? " preuves accordées"
                : " granted consent records"}

            </p>

            {!consentInventoryComplete && (

              <p
                role="alert"
                className="adm-rec-error"
              >
                {fr
                  ? "Inventaire incomplet ou ambigu. Publication à vérifier."
                  : "Incomplete or ambiguous consent inventory. Publication requires review."}
              </p>

            )}

            <p className="adm-detail-meta">{fr ? "Consentements obligatoires accordés et non ambigus : " : "Required consents granted and unambiguous: "}{requiredConsents.length - missingRequired.length} / {requiredConsents.length}</p>
            {missingRequired.length > 0 && <div role="alert" className="adm-consent-missing"><strong>{fr ? "Conditions de publication à vérifier" : "Publication requirements to review"}</strong><ul>{missingRequired.map(type => <li key={type}>{localized(type,language)}</li>)}</ul><p>{fr ? "Preuve absente, refusée, ambiguë ou liée à une autre version. La validation serveur reste obligatoire." : "Evidence missing, refused, ambiguous or bound to another version. Server validation remains mandatory."}</p></div>}
            {missingOptional.length > 0 && <p className="adm-detail-meta">{fr ? "Preuves facultatives absentes : " : "Missing optional evidence: "}{missingOptional.map(type=>localized(type,language)).join(", ")}</p>}
            {data.consents.map(consent => (

              <div
                className="adm-detail-consent"
                key={consent.id}
              >

                <div className="adm-detail-consent-heading">

                  <strong>
                    {localized(
                      consent.type,
                      language
                    )}{" — "}<span className="adm-consent-kind">{requiredConsents.includes(consent.type) ? (fr ? "Obligatoire" : "Required") : expectedConsents.includes(consent.type) ? (fr ? "Facultatif" : "Optional") : (fr ? "À classifier" : "Unclassified")}</span>
                  </strong>

                  <span className={
                    consent.granted
                      ? "adm-rec-status adm-rec-approved"
                      : "adm-rec-status adm-rec-withdrawn"
                  }>
                    {consent.granted
                      ? fr ? "Accordé" : "Granted"
                      : fr ? "Refusé" : "Refused"}
                  </span>

                </div>

                {consent.approvedValue !== null && (

                  <p className="adm-detail-value">

                    {fr
                      ? "Valeur enregistrée : "
                      : "Recorded value: "}

                    <strong>
                      {consent.approvedValue}
                    </strong>

                  </p>

                )}

                {consent.type === "publish_quote" && (
                  <p className="adm-detail-meta">
                    {original &&
                      consent.versionId === original.id
                      ? fr
                        ? "Preuve liée à la version originale."
                        : "Evidence linked to the original version."
                      : fr
                        ? "Correspondance de version à vérifier."
                        : "Version binding requires verification."}
                  </p>
                )}

                <details className="adm-detail-evidence">

                  <summary>
                    {fr
                      ? "Afficher la preuve de consentement"
                      : "Show consent evidence"}
                  </summary>

                  <p className="adm-detail-quote">
                    {consent.notice}
                  </p>

                  <dl className="adm-detail-grid">

                    <Field
                      label={fr ? "Version de la notice" : "Notice version"}
                      value={consent.consentVersion}
                    />

                    <Field
                      label={fr ? "Source de la preuve" : "Evidence source"}
                      value={consent.evidenceSource}
                    />

                    <Field
                      label={fr ? "Enregistré le" : "Recorded at"}
                      value={date(consent.recordedAt)}
                    />

                    <Field
                      label={fr ? "Version associée" : "Linked version"}
                      value={consent.versionId}
                    />

                  </dl>

                </details>

              </div>

            ))}

            <p className="adm-rec-notice">

              {fr
                ? "Les preuves affichées ne constituent pas une validation automatique de l'éligibilité à la publication."
                : "Displayed evidence does not constitute automatic publication eligibility approval."}

            </p>

          </article>

          <article className="adm-card">

            <h2>
              {fr
                ? "Publications enregistrées"
                : "Recorded publications"}
            </h2>

            {data.publications.length === 0 && (
              <p>
                {fr
                  ? "Aucune publication enregistrée."
                  : "No recorded publication."}
              </p>
            )}

            {data.publications.map(publication => (

              <div
                className="adm-detail-publication"
                key={publication.id}
              >

                <h3>{publication.displayName}</h3>

                <dl className="adm-detail-grid">

                  <Field
                    label={fr ? "Statut" : "Status"}
                    value={localized(
                      publication.status,
                      language
                    )}
                  />

                  <Field
                    label={fr ? "Fonction affichée" : "Displayed role"}
                    value={publication.displayRole}
                  />

                  <Field
                    label={fr ? "Organisation affichée" : "Displayed organization"}
                    value={publication.displayOrganization}
                  />

                  <Field
                    label={fr ? "Secteur affiché" : "Displayed industry"}
                    value={publication.displayIndustrySector}
                  />

                  <Field
                    label="Relation FR"
                    value={publication.displayRelationshipFr}
                  />

                  <Field
                    label="Relationship EN"
                    value={publication.displayRelationshipEn}
                  />

                  <Field
                    label="LinkedIn"
                    value={publication.linkedinUrl}
                  />

                  <Field
                    label={fr ? "Date de publication" : "Publication date"}
                    value={date(publication.publishedAt)}
                  />

                  <Field
                    label={fr ? "Date de retrait" : "Withdrawal date"}
                    value={date(publication.unpublishedAt)}
                  />

                </dl>

                {data.versions
                  .filter(version =>
                    version.id ===
                      publication.originalVersionId
                  )
                  .map(version => (

                    <blockquote
                      key={version.id}
                      className="adm-detail-quote"
                    >
                      {version.content}
                    </blockquote>

                  ))}

              </div>

            ))}

          </article>

          <article className="adm-card">

            <h2>
              {fr
                ? "Historique individuel"
                : "Individual review history"}
            </h2>

            {data.reviews.length === 0 && (
              <p>
                {fr
                  ? "Aucune opération de modération enregistrée."
                  : "No recorded moderation action."}
              </p>
            )}

            {data.reviews.map(review => (

              <div
                key={review.id}
                className="adm-detail-history"
              >

                <strong>
                  {localized(
                    review.action,
                    language
                  )}
                </strong>

                <p className="adm-detail-meta">
                  {date(review.reviewedAt)}
                </p>

                <dl className="adm-detail-grid">

                  <Field
                    label={fr ? "Responsable" : "Reviewer"}
                    value={review.reviewedBy}
                  />

                  <Field
                    label={fr ? "Statut précédent" : "Previous status"}
                    value={review.previousStatus
                      ? localized(
                          review.previousStatus,
                          language
                        )
                      : null}
                  />

                  <Field
                    label={fr ? "Nouveau statut" : "New status"}
                    value={review.newStatus
                      ? localized(
                          review.newStatus,
                          language
                        )
                      : null}
                  />

                  <Field
                    label={fr ? "Code du motif" : "Reason code"}
                    value={review.reasonCode}
                  />

                </dl>

              </div>

            ))}

          </article>

          <article className="adm-card">

            <h2>
              {fr ? "Conservation" : "Retention"}
            </h2>

            {publicationProtected && <p className="adm-detail-private">{fr ? "Publication active : l’échéance enregistrée n’est pas une date de suppression automatique. La revue de conservation demeure nécessaire." : "Active publication: the recorded deadline is not an automatic deletion date. Retention review remains necessary."}</p>}
            {data.retention.legalHold && <p className="adm-detail-private">{fr ? "Gel actif : aucune purge pendant le gel." : "Active hold: no purge during the hold."}</p>}
            <dl className="adm-detail-grid">

              <Field
                label={fr ? "Échéance enregistrée" : "Recorded retention deadline"}
                value={date(
                  data.retention.retentionDueAt
                )}
              />

              <Field
                label={fr ? "Prochaine revue" : "Next review"}
                value={date(
                  data.retention.reviewDueAt
                )}
              />

              <Field
                label={fr ? "Gel de conservation" : "Legal hold"}
                value={data.retention.legalHold
                  ? fr ? "Actif" : "Active"
                  : fr ? "Inactif" : "Inactive"}
              />

              <Field
                label={fr ? "Date de rejet" : "Rejection date"}
                value={date(
                  data.retention.rejectedAt
                )}
              />

              <Field
                label={fr ? "Date de retrait" : "Withdrawal date"}
                value={date(
                  data.retention.withdrawnAt
                )}
              />

            </dl>

          </article>

          <AdminRecommendationActions
            key={submission.id + ":" + submission.updatedAt}
            data={data}
            language={language}
            onChanged={() => {
              reload();
              onChanged();
            }}
          />



        </>

      )}

    </section>
  );

}
