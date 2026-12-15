"use client";

/**
 * MBY Consulting - Bilingual MFA interface
 *
 * ADM-UI.04 / D03.03-D02-D01
 *
 * Same-origin API requests.
 * Ephemeral enrollment information.
 * No browser storage of authentication material.
 * No automatic enrollment retries.
 */

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  ShieldCheck,
  LockKeyhole,
  ArrowLeft,
} from "lucide-react";

import styles from "./admin-login.module.css";
import mfaStyles from "./admin-mfa.module.css";

import {
  isAdminMfaEnrollmentPayload,
} from "../../lib/admin/mfa-enrollment-contract";

// ============================================================
// 1. Interface contracts
// ============================================================

type Language = "fr" | "en";

type Stage =
  | "loading"
  | "initialize"
  | "authorization"
  | "enrollment"
  | "verify"
  | "enrollment_complete"
  | "complete"
  | "blocked";

type Endpoint =
  | "status"
  | "begin"
  | "enroll"
  | "verify"
  | "cancel";

type MfaResponse = {
  code: string;
  eligibility?: "active" | "pending_mfa" | "denied";
  intermediateExpiresAt?: string;
  session?: {
    purpose: "initial_enrollment" | "authentication";
    status: string;
    attemptsRemaining: number;
    expiresAt: string;
  } | null;
  qrCode?: string;
  manualSetupKey?: string;
};

// ============================================================
// 2. Bilingual copy
// ============================================================

const copy = {
  fr: {
    administration: "Administration privée",
    security: "Sécurité renforcée",
    securityDescription:
      "Authentification multifacteur obligatoire.",
    privateArea: "Espace privé",
    title: "Vérification MFA",
    loading: "Vérification de la session...",
    initialize: "Continuer vers la vérification",
    authorizationTitle: "Autorisation initiale",
    authorizationDescription:
      "Saisissez votre autorisation temporaire d'enrôlement.",
    authorizationLabel: "Autorisation d'enrôlement",
    continue: "Continuer",
    enrollmentTitle: "Configurer votre authentificateur",
    enrollmentDescription:
      "Créez votre facteur TOTP, puis scannez le QR Code.",
    createFactor: "Générer le QR Code",
    scan: "Scannez ce QR Code avec votre application d'authentification.",
    manualKey: "Afficher la clé manuelle",
    verifyDescription:
      "Saisissez le code à six chiffres de votre application.",
    code: "Code de vérification",
    verify: "Vérifier le code",
    remaining: "Tentatives restantes",
    time: "Temps restant",
    processing: "Traitement en cours...",
    cancel: "Annuler la connexion",
    back: "Retour à la connexion",
    enrollmentComplete:
      "Enrôlement vérifié. Votre facteur doit maintenant être approuvé avant l'activation de votre compte.",
    complete:
      "Authentification MFA vérifiée. L'accès administratif n'est pas encore activé.",
    expired: "La session intermédiaire a expiré.",
    unavailable: "Service temporairement indisponible.",
    denied: "L'opération a été refusée.",
    invalidCode: "Code incorrect. Veuillez réessayer.",
    invalidRequest: "La demande est invalide.",
    busy: "Une opération est déjà réservée ou en cours.",
    limited: "Nombre maximal de tentatives atteint.",
    restart: "Le parcours doit être repris de manière sécurisée.",
    secretWarning:
      "Ne partagez ni le QR Code ni la clé de configuration.",
    test: "Authentification multifacteur — Test",
    production: "Authentification multifacteur — Production",
  },
  en: {
    administration: "Private administration",
    security: "Enhanced security",
    securityDescription:
      "Multi-factor authentication is mandatory.",
    privateArea: "Private area",
    title: "MFA verification",
    loading: "Checking your session...",
    initialize: "Continue to verification",
    authorizationTitle: "Initial authorization",
    authorizationDescription:
      "Enter your temporary enrollment authorization.",
    authorizationLabel: "Enrollment authorization",
    continue: "Continue",
    enrollmentTitle: "Configure your authenticator",
    enrollmentDescription:
      "Create your TOTP factor, then scan the QR code.",
    createFactor: "Generate QR code",
    scan: "Scan this QR code with your authenticator app.",
    manualKey: "Show manual setup key",
    verifyDescription:
      "Enter the six-digit code from your authenticator app.",
    code: "Verification code",
    verify: "Verify code",
    remaining: "Attempts remaining",
    time: "Time remaining",
    processing: "Processing...",
    cancel: "Cancel sign-in",
    back: "Return to sign-in",
    enrollmentComplete:
      "Enrollment verified. Your factor must now be approved before your account is activated.",
    complete:
      "MFA verified. Opening the dashboard...",
    expired: "The intermediate session has expired.",
    unavailable: "Service temporarily unavailable.",
    denied: "The operation was denied.",
    invalidCode: "Incorrect code. Please try again.",
    invalidRequest: "Invalid request.",
    busy: "An operation is already reserved or in progress.",
    limited: "Maximum number of attempts reached.",
    restart: "The authentication flow must be restarted securely.",
    secretWarning:
      "Do not share your QR code or setup key.",
    test: "Multi-factor authentication — Test",
    production: "Multi-factor authentication — Production",
  },
} as const;

// ============================================================
// 3. Same-origin request helper
// ============================================================

async function callMfa(
  endpoint: Endpoint,
  body: Record<string, string> = {},
  signal?: AbortSignal
): Promise<MfaResponse> {

  const timeout =
    AbortSignal.timeout(60_000);

  const response = await fetch(
    `/admin/api/auth/mfa/${endpoint}/`,
    {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: signal
        ? AbortSignal.any([signal, timeout])
        : timeout,
    }
  );

  const result: unknown =
    await response.json();

  if (
    !result ||
    typeof result !== "object" ||
    !("code" in result) ||
    typeof result.code !== "string"
  ) {
    throw new Error("Invalid MFA response.");
  }

  return result as MfaResponse;

}

// ============================================================
// 4. MFA component
// ============================================================

export default function AdminMfa({
  initialLanguage,
  environment,
}: {
  initialLanguage: Language;
  environment: "test" | "production";
}) {

  const [language, setLanguage] =
    useState(initialLanguage);

  const [stage, setStage] =
    useState<Stage>("loading");

  const [busy, setBusy] = useState(false);

  const [notice, setNotice] =
    useState<keyof typeof copy.fr | null>(null);

  const [deadline, setDeadline] =
    useState<number | null>(null);

  const [seconds, setSeconds] =
    useState<number | null>(null);

  const [attempts, setAttempts] =
    useState<number | null>(null);

  const [qrCode, setQrCode] =
    useState<string | null>(null);

  const [manualSetupKey, setManualSetupKey] =
    useState<string | null>(null);

  const authorizationRef =
    useRef<HTMLInputElement>(null);

  const codeRef =
    useRef<HTMLInputElement>(null);

  const operationRef = useRef(false);

  const t = copy[language];

  function clearEnrollmentInformation() {

    setQrCode(null);
    setManualSetupKey(null);

    if (authorizationRef.current) {
      authorizationRef.current.value = "";
    }

    if (codeRef.current) {
      codeRef.current.value = "";
    }

  }

  // ==========================================================
  // 5. Load initial server-authorized state
  // ==========================================================

  useEffect(() => {

    const controller =
      new AbortController();

    async function loadStatus() {

      try {

        const result = await callMfa(
          "status",
          {},
          controller.signal
        );

        if (controller.signal.aborted) {
          return;
        }

        if (
          result.code !== "MFA_STATUS_AVAILABLE" ||
          !result.intermediateExpiresAt
        ) {
          setStage("blocked");
          setNotice("unavailable");
          return;
        }

        const expiration = Date.parse(
          result.session?.expiresAt ??
          result.intermediateExpiresAt
        );

        if (
          !Number.isFinite(expiration) ||
          expiration <= Date.now()
        ) {
          setStage("blocked");
          setNotice("expired");
          return;
        }

        setDeadline(expiration);

        if (
          result.session &&
          result.session.status !== "open"
        ) {
          setStage("blocked");
          setNotice("restart");
          return;
        }

        if (result.session) {

          setAttempts(
            result.session.attemptsRemaining
          );

          setStage(
            result.session.purpose ===
              "initial_enrollment"
              ? "enrollment"
              : "verify"
          );

        } else if (
          result.eligibility === "pending_mfa"
        ) {

          setStage("authorization");

        } else if (
          result.eligibility === "active"
        ) {

          setStage("initialize");

        } else {

          setStage("blocked");
          setNotice("denied");

        }

      } catch {

        if (!controller.signal.aborted) {
          setStage("blocked");
          setNotice("unavailable");
        }

      }

    }

    void loadStatus();

    return () => controller.abort();

  }, []);

  // ==========================================================
  // 6. Local expiration indicator
  // ==========================================================

  useEffect(() => {

    if (
      deadline === null ||
      stage === "complete" ||
      stage === "enrollment_complete" ||
      stage === "blocked"
    ) {
      return;
    }

    const timer = window.setInterval(() => {

      const remaining = Math.max(
        0,
        Math.ceil(
          (deadline - Date.now()) / 1000
        )
      );

      setSeconds(remaining);

      if (remaining === 0) {

        setQrCode(null);
        setManualSetupKey(null);
        setStage("blocked");
        setNotice("expired");

      }

    }, 250);

    return () =>
      window.clearInterval(timer);

  }, [deadline, stage]);

  // ==========================================================
  // 7. Process explicit user operations
  // ==========================================================

  async function execute(
    endpoint: Endpoint,
    body: Record<string, string> = {}
  ) {

    if (operationRef.current) {
      return;
    }

    if (
      endpoint !== "cancel" &&
      deadline !== null &&
      deadline <= Date.now()
    ) {
      clearEnrollmentInformation();
      setStage("blocked");
      setNotice("expired");
      return;
    }

    operationRef.current = true;

    setBusy(true);
    setNotice(null);

    try {

      const result = await callMfa(
        endpoint,
        body
      );

      // Never display enrollment information
      // received after the local absolute deadline.

      if (
        deadline !== null &&
        deadline <= Date.now() &&
        endpoint !== "cancel"
      ) {
        clearEnrollmentInformation();
        setStage("blocked");
        setNotice("expired");
        return;
      }

      switch (result.code) {

        case "ENROLLMENT_READY":
          setAttempts(5);
          setStage("enrollment");
          break;

        case "ENROLLMENT_REQUIRED":
          setStage("authorization");
          break;

        case "MFA_READY":
          setAttempts(5);
          setStage("verify");
          break;

        case "ENROLLMENT_CREATED":

          if (!isAdminMfaEnrollmentPayload(result)) {

            // Reject malformed enrollment information.
            // Never log QR data or setup secrets.

            throw new Error("Invalid enrollment response.");

          }

          setQrCode(result.qrCode);
          setManualSetupKey(
            result.manualSetupKey
          );

          setStage("verify");
          break;

        case "ENROLLMENT_VERIFIED":
          clearEnrollmentInformation();
          setStage("enrollment_complete");
          break;

        case "MFA_VERIFIED":
          clearEnrollmentInformation();
          setStage("complete");
          window.location.replace(
            "/admin/?lang=" + language
          );
          break;

        case "MFA_CANCELLED":
          clearEnrollmentInformation();
          window.location.replace(
            `/admin/login/?lang=${language}`
          );
          break;

        case "MFA_INVALID_CODE":

          setNotice("invalidCode");

          // Refresh the authoritative SQL counter.

          {
            const status =
              await callMfa("status");

            if (
              status.code !== "MFA_STATUS_AVAILABLE" ||
              status.session?.status !== "open"
            ) {
              clearEnrollmentInformation();
              setStage("blocked");
              setNotice("restart");
              break;
            }

            setAttempts(
              status.session.attemptsRemaining
            );
          }

          break;

        case "INVALID_REQUEST":
          setNotice("invalidRequest");
          break;

        case "MFA_BUSY":
          setNotice("busy");
          break;

        case "MFA_DENIED":
          setNotice("denied");
          break;

        case "MFA_RATE_LIMITED":
          clearEnrollmentInformation();
          setStage("blocked");
          setNotice("limited");
          break;

        case "MFA_EXPIRED":
          clearEnrollmentInformation();
          setStage("blocked");
          setNotice("expired");
          break;

        case "MFA_RESTART_REQUIRED":
          clearEnrollmentInformation();
          setStage("blocked");
          setNotice("restart");
          break;

        default:
          clearEnrollmentInformation();
          setStage("blocked");
          setNotice("unavailable");

      }

    } catch {

      clearEnrollmentInformation();
      setStage("blocked");
      setNotice("unavailable");

    } finally {

      if (authorizationRef.current) {
        authorizationRef.current.value = "";
      }

      if (codeRef.current) {
        codeRef.current.value = "";
      }

      operationRef.current = false;

      setBusy(false);

    }

  }

  function submitAuthorization(
    event: FormEvent<HTMLFormElement>
  ) {

    event.preventDefault();

    const authorization =
      authorizationRef.current?.value.trim();

    if (
      !authorization ||
      !/^[0-9a-f]{64}$/.test(authorization)
    ) {
      setNotice("invalidRequest");
      return;
    }

    void execute(
      "begin",
      { authorization }
    );

  }

  function submitCode(
    event: FormEvent<HTMLFormElement>
  ) {

    event.preventDefault();

    const code =
      codeRef.current?.value.trim();

    if (!code || !/^[0-9]{6}$/.test(code)) {
      setNotice("invalidRequest");
      return;
    }

    void execute(
      "verify",
      { code }
    );

  }

  const terminal =
    stage === "complete" ||
    stage === "enrollment_complete";

  // ==========================================================
  // 8. Interface
  // ==========================================================

  return (
    <main className={styles.page} lang={language}>

      <aside className={styles.brandPanel}>

        <div>
          <div className={styles.brand}>
            MBY Consulting
          </div>

          <div className={styles.brandSubtitle}>
            {t.administration}
          </div>
        </div>

        <div className={styles.brandContent}>
          <ShieldCheck
            size={76}
            strokeWidth={1.25}
            aria-hidden="true"
          />

          <h2>{t.security}</h2>
          <p>{t.securityDescription}</p>
        </div>

        <div className={styles.brandFooter}>
          MBY Consulting · Administration
        </div>

      </aside>

      <section className={styles.workspace}>

        <div className={styles.card}>

          <div className={styles.topBar}>

            <span className={styles.eyebrow}>
              {t.privateArea}
            </span>

            <div className={styles.languages}>

              {(["fr", "en"] as const).map(item => (

                <button
                  key={item}
                  type="button"
                  disabled={busy}
                  aria-pressed={language === item}
                  className={
                    language === item
                      ? styles.activeLanguage
                      : styles.language
                  }
                  onClick={() => setLanguage(item)}
                >
                  {item.toUpperCase()}
                </button>

              ))}

            </div>

          </div>

          <h1 className={styles.title}>
            {stage === "authorization"
              ? t.authorizationTitle
              : stage === "enrollment"
                ? t.enrollmentTitle
                : t.title}
          </h1>

          {!terminal &&
            stage !== "blocked" &&
            seconds !== null && (

              <div className={mfaStyles.sessionInfo}>

                <span>{t.time}</span>

                <strong>
                  {Math.floor(seconds / 60)}:
                  {String(seconds % 60).padStart(2, "0")}
                </strong>

              </div>

            )}

          {stage === "loading" && (
            <p role="status">{t.loading}</p>
          )}

          {stage === "initialize" && (

            <button
              type="button"
              className={styles.submit}
              disabled={busy}
              onClick={() => void execute("begin")}
            >
              {t.initialize}
            </button>

          )}

          {stage === "authorization" && (

            <>

              <p className={styles.description}>
                {t.authorizationDescription}
              </p>

              <form
                className={styles.fields}
                onSubmit={submitAuthorization}
                aria-busy={busy}
              >

                <label htmlFor="mfa-authorization">
                  {t.authorizationLabel}
                </label>

                <input
                  id="mfa-authorization"
                  ref={authorizationRef}
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  minLength={64}
                  maxLength={64}
                  required
                  disabled={busy}
                />

                <button
                  type="submit"
                  className={styles.submit}
                  disabled={busy}
                >
                  {t.continue}
                </button>

              </form>

            </>

          )}

          {stage === "enrollment" && (

            <div className={mfaStyles.enrollment}>

              <p className={styles.description}>
                {t.enrollmentDescription}
              </p>

              <button
                type="button"
                className={styles.submit}
                disabled={busy}
                onClick={() => void execute("enroll")}
              >
                {t.createFactor}
              </button>

              <button
                type="button"
                className={mfaStyles.secondary}
                disabled={busy}
                onClick={() => setStage("verify")}
              >
                {t.verify}
              </button>

            </div>

          )}

          {stage === "verify" && (

            <>

              {qrCode && (

                <div className={mfaStyles.qrPanel}>

                  <p>{t.scan}</p>

                  {/* Native, local-only QR image.
                      Never use an external image optimizer. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrCode}
                    width={200}
                    height={200}
                    alt="TOTP QR Code"
                    referrerPolicy="no-referrer"
                  />

                  {manualSetupKey && (

                    <details>
                      <summary>{t.manualKey}</summary>

                      <code className={mfaStyles.setupKey}>
                        {manualSetupKey}
                      </code>
                    </details>

                  )}

                  <p className={mfaStyles.secretWarning}>
                    {t.secretWarning}
                  </p>

                </div>

              )}

              <p className={styles.description}>
                {t.verifyDescription}
              </p>

              <form
                className={styles.fields}
                onSubmit={submitCode}
                aria-busy={busy}
              >

                <label htmlFor="mfa-code">
                  {t.code}
                </label>

                <input
                  id="mfa-code"
                  ref={codeRef}
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  minLength={6}
                  maxLength={6}
                  required
                  disabled={busy}
                  className={mfaStyles.codeInput}
                />

                <button
                  type="submit"
                  className={styles.submit}
                  disabled={busy}
                >
                  <LockKeyhole
                    size={16}
                    aria-hidden="true"
                  />

                  {t.verify}
                </button>

              </form>

              {attempts !== null && (

                <p className={mfaStyles.attempts}>
                  {t.remaining}: <strong>{attempts}</strong>
                </p>

              )}

            </>

          )}

          {terminal && (

            <div
              className={mfaStyles.completion}
              role="status"
            >

              <ShieldCheck
                size={32}
                aria-hidden="true"
              />

              <p>
                {stage === "enrollment_complete"
                  ? t.enrollmentComplete
                  : t.complete}
              </p>

            </div>

          )}

          <p
            className={styles.notice}
            role="status"
            aria-live="polite"
          >
            {busy
              ? t.processing
              : notice
                ? t[notice]
                : ""}
          </p>

          {!terminal ? (

            <button
              type="button"
              disabled={busy}
              className={mfaStyles.secondary}
              onClick={() => void execute("cancel")}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              {t.cancel}
            </button>

          ) : (

            <a
              className={styles.back}
              href={`/admin/login/?lang=${language}`}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              {t.back}
            </a>

          )}

          <div className={styles.preview}>
            {environment === "production" ? t.production : t.test}
          </div>

        </div>

      </section>

    </main>
  );

}
