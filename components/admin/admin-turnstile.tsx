"use client";

/**
 * MBY Consulting - Administrative Turnstile widget
 *
 * ADM-UI.04 / D03.03-C05-E04
 *
 * Dedicated administrative TEST site key.
 * Explicit widget rendering and lifecycle management.
 * Ephemeral token transmission to the parent component.
 * No persistent token storage or logging.
 */

import Script from "next/script";
import { useEffect, useRef, useState } from "react";

type Language = "fr" | "en";

type TurnstileStatus =
  | "loading"
  | "pending"
  | "verified"
  | "expired"
  | "error";

type TurnstileOptions = {
  sitekey: string;
  language: Language;
  theme: "light";
  size: "flexible";
  action: string;
  "response-field": boolean;
  callback: (token: string) => void;
  "expired-callback": () => void;
  "error-callback": (code: string) => void;
  "timeout-callback": () => void;
};

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: TurnstileOptions
  ) => string;

  remove: (widgetId: string) => void;
};

type Props = {
  siteKey: string;
  language: Language;
  onTokenChange: (token: string | null) => void;
  resetKey?: number;
};

// ============================================================
// 1. Bilingual security messages
// ============================================================

const messages = {
  fr: {
    loading: "Chargement de la vérification de sécurité...",
    pending: "Vérification de sécurité en cours.",
    verified: "Jeton de sécurité obtenu.",
    expired: "Vérification expirée. Veuillez recommencer.",
    error: "Vérification indisponible. Veuillez réessayer.",
    retry: "Relancer la vérification",
  },
  en: {
    loading: "Loading security verification...",
    pending: "Security verification in progress.",
    verified: "Security token obtained.",
    expired: "Verification expired. Please try again.",
    error: "Verification unavailable. Please retry.",
    retry: "Restart verification",
  },
} as const;

// ============================================================
// 2. Cloudflare API access
// ============================================================

function getTurnstile(): TurnstileApi | undefined {
  return (
    window as Window & {
      turnstile?: TurnstileApi;
    }
  ).turnstile;
}

// ============================================================
// 3. Administrative widget
// ============================================================

export default function AdminTurnstile({
  siteKey,
  language,
  onTokenChange,
  resetKey = 0,
}: Props) {

  const containerRef = useRef<HTMLDivElement>(null);

  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const [status, setStatus] =
    useState<TurnstileStatus>("loading");

  const t = messages[language];

  // ==========================================================
  // 4. Explicit widget lifecycle
  // ==========================================================

  useEffect(() => {

    if (!ready || !containerRef.current) {
      return;
    }

    const api = getTurnstile();

    if (!api) {
      return;
    }

    let active = true;
    let widgetId: string | null = null;
    let expirationTimer: number | undefined;

    function clearExpirationTimer() {
      if (expirationTimer !== undefined) {
        window.clearTimeout(expirationTimer);
        expirationTimer = undefined;
      }
    }

    function invalidate(
      nextStatus: TurnstileStatus
    ) {
      if (!active) return;

      clearExpirationTimer();
      onTokenChange(null);
      setStatus(nextStatus);
    }

    const timer = window.setTimeout(() => {

      if (!active || !containerRef.current) {
        return;
      }

      try {

        invalidate("pending");

        widgetId = api.render(
          containerRef.current,
          {
            sitekey: siteKey,
            language,
            theme: "light",
            size: "flexible",
            action: "admin_login",
            "response-field": false,

            callback(token) {

              if (!active) return;

              if (!token || token.length > 2048) {
                invalidate("error");
                return;
              }

              clearExpirationTimer();

              // Memory only. Never log the token.
              onTokenChange(token);
              setStatus("verified");

              // Conservative local expiration.
              expirationTimer = window.setTimeout(
                () => invalidate("expired"),
                290_000
              );
            },

            "expired-callback"() {
              invalidate("expired");
            },

            "error-callback"() {
              invalidate("error");
            },

            "timeout-callback"() {
              invalidate("expired");
            },
          }
        );

      } catch {
        invalidate("error");
      }

    }, 0);

    return () => {

      active = false;

      window.clearTimeout(timer);
      clearExpirationTimer();

      // Invalidate tokens when the widget is replaced.
      onTokenChange(null);

      if (widgetId !== null) {
        api.remove(widgetId);
      }
    };

  }, [
    ready,
    siteKey,
    language,
    attempt,
    resetKey,
    onTokenChange,
  ]);

  // ==========================================================
  // 5. Manual verification restart
  // ==========================================================

  function retry() {

    onTokenChange(null);
    setStatus("loading");

    if (getTurnstile()) {
      setReady(true);
      setAttempt((previous) => previous + 1);
    } else {
      window.location.reload();
    }
  }

  // ==========================================================
  // 6. Widget presentation
  // ==========================================================

  return (
    <div>
      <Script
        id="mby-admin-turnstile"
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"

        onReady={() => {
          if (getTurnstile()) {
            setReady(true);
          } else {
            onTokenChange(null);
            setStatus("error");
          }
        }}

        onError={() => {
          onTokenChange(null);
          setStatus("error");
        }}
      />

      <div ref={containerRef} />

      <p role="status" aria-live="polite">
        {t[status]}
      </p>

      {(status === "expired" ||
        status === "error") && (
        <button type="button" onClick={retry}>
          {t.retry}
        </button>
      )}
    </div>
  );
}
