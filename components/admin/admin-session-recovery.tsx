"use client";

/**
 * MBY Consulting - Explicit session recovery.
 */

import { useRef, useState } from "react";

import {
  requestAdminSession,
} from "./admin-session-request";

import styles from "./admin-session-controls.module.css";

export default function AdminSessionRecovery({
  language,
}: {
  language: "fr" | "en";
}) {

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const running = useRef(false);

  const fr = language === "fr";

  async function recover() {

    if (running.current) {
      return;
    }

    running.current = true;
    setBusy(true);
    setMessage("");

    try {

      const result =
        await requestAdminSession("refresh");

      if (
        result.status === 200 &&
        result.code === "SESSION_READY"
      ) {

        window.location.replace(
          "/admin/?lang=" + language
        );

        return;

      }

      if (result.status === 401) {

        window.location.replace(
          "/admin/login/?lang=" + language
        );

        return;

      }

      setMessage(
        result.status === 409
          ? fr
            ? "Une actualisation est déjà en cours."
            : "A refresh is already running."
          : fr
            ? "Service indisponible. Veuillez réessayer."
            : "Service unavailable. Please try again."
      );

    } catch {

      setMessage(
        fr
          ? "Impossible de vérifier la session."
          : "Unable to verify the session."
      );

    } finally {

      running.current = false;
      setBusy(false);

    }

  }

  return (
    <main className={styles.recovery} lang={language}>
      <section className={styles.recoveryCard}>

        <strong>MBY Consulting</strong>

        <h1>
          {fr
            ? "Vérification de votre session"
            : "Session verification"}
        </h1>

        <p>
          {fr
            ? "Actualisez votre session pour continuer."
            : "Refresh your session to continue."}
        </p>

        <button
          type="button"
          className={styles.primary}
          disabled={busy}
          onClick={() => void recover()}
        >
          {busy
            ? fr ? "Vérification..." : "Checking..."
            : fr ? "Actualiser la session" : "Refresh session"}
        </button>

        <p role="status" aria-live="polite">
          {message}
        </p>

        <a href={"/admin/login/?lang=" + language}>
          {fr
            ? "Retour à la connexion"
            : "Return to sign-in"}
        </a>

      </section>
    </main>
  );

}
