"use client";

/**
 * MBY Consulting - Bilingual administrative login
 *
 * ADM-UI.04 / D03.03-C05-E07
 *
 * Controlled authentication activation.
 * Ephemeral credentials and CAPTCHA token.
 * Same-origin authentication requests.
 * No browser session persistence in this phase.
 */

import {
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  ShieldCheck,
  ArrowLeft,
  LockKeyhole,
} from "lucide-react";

import styles from "./admin-login.module.css";
import AdminTurnstile from "./admin-turnstile";

type Language = "fr" | "en";

type LoginStatus =
  | "idle"
  | "pending"
  | "verified"
  | "failed"
  | "invalid"
  | "limited"
  | "unavailable"
  | "disabled"
  | "rejected";

// ============================================================
// 1. Bilingual interface
// ============================================================

const copy = {
  fr: {
    administration: "Administration privée",
    secureArea: "Espace administratif sécurisé",
    restricted: "Accès réservé aux administrateurs autorisés.",
    mfa: "Authentification multifacteur obligatoire.",
    privateArea: "Espace privé",
    title: "Connexion",
    description: "Accédez à votre espace administratif.",
    email: "Adresse courriel",
    password: "Mot de passe",
    signIn: "Se connecter",
    back: "Retour au portfolio",
    preview: "Interface de démonstration — Test",
    testMode: "Authentification primaire — Test",
    productionMode: "Authentification primaire — Production",

    status: {
      idle: "Veuillez saisir vos identifiants et compléter la vérification de sécurité.",
      pending: "Vérification de vos identifiants en cours...",
      verified: "Poursuite vers la vérification MFA.",
      failed: "Connexion impossible. Veuillez vérifier vos identifiants et recommencer la vérification de sécurité.",
      invalid: "La demande est invalide. Veuillez vérifier les champs.",
      limited: "Trop de tentatives. Veuillez patienter jusqu’à 15 minutes avant de réessayer.",
      unavailable: "Service temporairement indisponible. Veuillez réessayer ultérieurement.",
      disabled: "Authentification indisponible pendant la configuration.",
      rejected: "La demande de connexion a été refusée.",
    },
  },

  en: {
    administration: "Private administration",
    secureArea: "Secure administrative area",
    restricted: "Access restricted to authorized administrators.",
    mfa: "Multi-factor authentication is mandatory.",
    privateArea: "Private area",
    title: "Sign in",
    description: "Access your administrative workspace.",
    email: "Email address",
    password: "Password",
    signIn: "Sign in",
    back: "Return to portfolio",
    preview: "Interface preview — Test",
    testMode: "Primary authentication — Test",
    productionMode: "Primary authentication — Production",

    status: {
      idle: "Enter your credentials and complete the security verification.",
      pending: "Verifying your credentials...",
      verified: "Continuing to MFA verification.",
      failed: "Unable to sign in. Check your credentials and complete a new security verification.",
      invalid: "Invalid request. Please check the form fields.",
      limited: "Too many attempts. Please wait up to 15 minutes before trying again.",
      unavailable: "Service temporarily unavailable. Please try again later.",
      disabled: "Authentication unavailable during configuration.",
      rejected: "The sign-in request was rejected.",
    },
  },
} as const;

// ============================================================
// 2. Administrative login component
// ============================================================

export default function AdminLogin({
  siteKey,
  authEnabled,
  environment,
}: {
  siteKey: string;
  authEnabled: boolean;
  environment: "test" | "production";
}) {

  const [language, setLanguage] =
    useState<Language>("fr");

  const [captchaToken, setCaptchaToken] =
    useState<string | null>(null);

  const [captchaResetKey, setCaptchaResetKey] =
    useState(0);

  const [status, setStatus] =
    useState<LoginStatus>("idle");

  const submittingRef = useRef(false);

  const passwordRef =
    useRef<HTMLInputElement>(null);

  const t = copy[language];

  const submitting = status === "pending";

  const canSubmit =
    authEnabled &&
    Boolean(captchaToken) &&
    !submitting;

  // ==========================================================
  // 3. Same-origin primary authentication
  // ==========================================================

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {

    event.preventDefault();

    if (
      !authEnabled ||
      !captchaToken ||
      submittingRef.current
    ) {
      return;
    }

    const formData =
      new FormData(event.currentTarget);

    const email = formData.get("email");
    const password = formData.get("password");

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password
    ) {
      setStatus("invalid");
      return;
    }

    submittingRef.current = true;
    setStatus("pending");

    const token = captchaToken;

    // Prevent reuse of the current token.
    setCaptchaToken(null);

    try {

      const response = await fetch(
        "/admin/api/auth/login/",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "same-origin",
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(60_000),
          body: JSON.stringify({
            email,
            password,
            captchaToken: token,
          }),
        }
      );

      const result = await response.json();

      if (
        response.status === 200 &&
        (
          result.code === "MFA_REQUIRED" ||
          result.code === "MFA_FLOW_EXISTS"
        )
      ) {
        setStatus("verified");

        if (passwordRef.current) {
          passwordRef.current.value = "";
        }

        window.location.replace(
          `/admin/mfa/?lang=${language}`
        );

      } else if (
        response.status === 400 &&
        result.code === "INVALID_REQUEST"
      ) {
        setStatus("invalid");

      } else if (
        response.status === 401 &&
        result.code === "AUTH_FAILED"
      ) {
        setStatus("failed");

      } else if (
        response.status === 403 &&
        result.code === "REQUEST_REJECTED"
      ) {
        setStatus("rejected");

      } else if (
        response.status === 404 &&
        result.code === "AUTH_DISABLED"
      ) {
        setStatus("disabled");

      } else if (
        response.status === 429 &&
        result.code === "RATE_LIMITED"
      ) {
        setStatus("limited");

      } else {
        setStatus("unavailable");
      }

    } catch {

      setStatus("unavailable");

    } finally {

      // Never persist or log credentials.

      if (passwordRef.current) {
        passwordRef.current.value = "";
      }

      setCaptchaToken(null);

      setCaptchaResetKey(
        (previous) => previous + 1
      );

      submittingRef.current = false;
    }
  }

  // ==========================================================
  // 4. Interface presentation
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
          <h2>{t.secureArea}</h2>
          <p>{t.restricted}</p>
          <p>{t.mfa}</p>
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
              {(["fr", "en"] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  disabled={submitting}
                  aria-pressed={language === item}
                  className={
                    language === item
                      ? styles.activeLanguage
                      : styles.language
                  }
                  onClick={() => {
                    if (language !== item) {
                      setCaptchaToken(null);
                      setLanguage(item);
                    }
                  }}
                >
                  {item.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <h1 className={styles.title}>
            {t.title}
          </h1>

          <p className={styles.description}>
            {t.description}
          </p>

          <form
            className={styles.fields}
            onSubmit={handleSubmit}
            aria-busy={submitting}
            method="post"
            action="/admin/api/auth/login/"
          >
            <label htmlFor="admin-email">
              {t.email}
            </label>

            <input
              id="admin-email"
              name="email"
              type="email"
              placeholder="nom@example.com"
              autoComplete="username"
              maxLength={254}
              required
              disabled={!authEnabled || submitting}
            />

            <label htmlFor="admin-password">
              {t.password}
            </label>

            <input
              ref={passwordRef}
              id="admin-password"
              name="password"
              type="password"
              autoComplete="current-password"
              maxLength={256}
              required
              disabled={!authEnabled || submitting}
            />

            <div className={styles.captcha}>
              <AdminTurnstile
                siteKey={siteKey}
                language={language}
                onTokenChange={setCaptchaToken}
                resetKey={captchaResetKey}
              />
            </div>

            <button
              type="submit"
              className={styles.submit}
              disabled={!canSubmit}
              data-captcha-ready={Boolean(captchaToken)}
            >
              <LockKeyhole
                size={16}
                aria-hidden="true"
              />

              {submitting
                ? t.status.pending
                : t.signIn}
            </button>
          </form>

          <p
            className={styles.notice}
            role="status"
            aria-live="polite"
            data-login-status={
              authEnabled ? status : "disabled"
            }
          >
            {authEnabled
              ? t.status[status]
              : t.status.disabled}
          </p>

          <a
            className={styles.back}
            href={`/${language}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ArrowLeft
              size={16}
              aria-hidden="true"
            />
            {t.back}
          </a>

          <div className={styles.preview}>
            {authEnabled
              ? (environment === "production" ? t.productionMode : t.testMode)
              : t.preview}
          </div>
        </div>
      </section>
    </main>
  );
}
