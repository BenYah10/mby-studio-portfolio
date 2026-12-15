"use client";

/**
 * MBY Consulting - Administrative session controls.
 *
 * Local deadlines protect presentation only.
 * PostgreSQL remains authoritative for access.
 */

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  requestAdminSession,
} from "./admin-session-request";

import styles from "./admin-session-controls.module.css";

import {
  AdminSessionContext,
} from "./admin-session-context";

const IDLE_MS = 15 * 60 * 1000;
const ACTIVITY_THROTTLE_MS = 60_000;
const REFRESH_THRESHOLD_MS = 120_000;

type Props = {
  language: "fr" | "en";
  expiresAt: number;
  idleExpiresAt: number;
  tokenExpiresAt: number;
  children: ReactNode;
};

export default function AdminSessionBoundary({
  language: initialLanguage,
  expiresAt,
  idleExpiresAt,
  tokenExpiresAt,
  children,
}: Props) {

  const [language, setLanguage] =
    useState<"fr" | "en">(initialLanguage);

  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState(false);
  const [message, setMessage] = useState("");

  const idleDeadline = useRef(idleExpiresAt);
  const lastActivity = useRef(0);
  const pending = useRef(false);
  const closing = useRef(false);
  const logoutRunning = useRef(false);

  const fr = language === "fr";

  useEffect(() => {

    let disposed = false;

    function navigate(path: string) {

      if (disposed || closing.current) {
        return;
      }

      closing.current = true;

      setClosed(true);

      window.location.replace(
        path + "?lang=" + language
      );

    }

    function checkDeadline(): boolean {

      if (disposed || closing.current) {
        return false;
      }

      const now = Date.now();

      if (
        now >= expiresAt ||
        now >= idleDeadline.current
      ) {

        navigate("/admin/login/");

        return false;

      }

      if (
        now >= tokenExpiresAt - REFRESH_THRESHOLD_MS
      ) {

        navigate("/admin/session/recover/");

        return false;

      }

      return true;

    }

    async function activity(event: Event) {

      if (
        !event.isTrusted ||
        disposed ||
        closing.current ||
        pending.current ||
        document.visibilityState !== "visible" ||
        !checkDeadline()
      ) {
        return;
      }

      const started = Date.now();

      if (
        started - lastActivity.current <
          ACTIVITY_THROTTLE_MS
      ) {
        return;
      }

      pending.current = true;
      lastActivity.current = started;

      try {

        const result =
          await requestAdminSession("activity");

        if (disposed || closing.current) {
          return;
        }

        if (
          result.status === 200 &&
          result.code === "ACTIVITY_RECORDED"
        ) {

          idleDeadline.current = Math.min(
            expiresAt,
            started + IDLE_MS
          );

        } else if (result.status === 401) {

          navigate("/admin/session/recover/");

        } else {

          setMessage(
            language === "fr"
              ? "Activité non confirmée."
              : "Activity not confirmed."
          );

        }

      } catch {

        if (!disposed && !closing.current) {

          setMessage(
            language === "fr"
              ? "Session temporairement indisponible."
              : "Session temporarily unavailable."
          );

        }

      } finally {

        pending.current = false;

      }

    }

    function onActivity(event: Event) {
      void activity(event);
    }

    function onVisibility() {

      if (document.visibilityState === "visible") {
        checkDeadline();
      }

    }

    function onPageShow(event: PageTransitionEvent) {

      if (event.persisted) {
        window.location.reload();
      }

    }

    document.addEventListener("pointerdown", onActivity);
    document.addEventListener("keydown", onActivity);

    document.addEventListener(
      "visibilitychange",
      onVisibility
    );

    window.addEventListener("pageshow", onPageShow);

    // Local deadline check, without network polling.

    const timer =
      window.setInterval(checkDeadline, 1000);

    return () => {

      disposed = true;

      window.clearInterval(timer);

      document.removeEventListener(
        "pointerdown",
        onActivity
      );

      document.removeEventListener(
        "keydown",
        onActivity
      );

      document.removeEventListener(
        "visibilitychange",
        onVisibility
      );

      window.removeEventListener(
        "pageshow",
        onPageShow
      );

    };

  }, [language, expiresAt, tokenExpiresAt]);

  async function logout() {

    if (logoutRunning.current) {
      return;
    }

    logoutRunning.current = true;
    closing.current = true;

    setBusy(true);
    setClosed(true);
    setMessage("");

    try {

      const result =
        await requestAdminSession("logout");

      if (
        result.status === 200 &&
        (
          result.code === "SESSION_SIGNED_OUT" ||
          result.code === "ADMINISTRATIVE_SESSION_CLOSED"
        )
      ) {

        window.location.replace(
          "/admin/login/?lang=" + language
        );

        return;

      }

      setMessage(
        fr
          ? "Déconnexion non confirmée. Réessayez."
          : "Logout not confirmed. Try again."
      );

    } catch {

      setMessage(
        fr
          ? "Impossible de confirmer la déconnexion."
          : "Unable to confirm logout."
      );

    } finally {

      logoutRunning.current = false;
      setBusy(false);

    }

  }


  return (
    <AdminSessionContext.Provider
      value={{
        language,
        setLanguage,
        busy,
        message,
        logout: () => void logout(),
      }}
    >

      {!closed ? children : (

        <main
          className={styles.recovery}
          lang={language}
        >

          <section className={styles.recoveryCard}>

            <strong>MBY Consulting</strong>

            <h1>
              {fr ? "Session administrative" : "Administrative session"}
            </h1>

            <p role="status">

              {message ||
                (fr
                  ? "Fermeture de la session..."
                  : "Closing the session...")}

            </p>

            {message && (

              <a href={"/admin/login/?lang=" + language}>

                {fr
                  ? "Retour à la connexion"
                  : "Return to sign-in"}

              </a>

            )}

          </section>

        </main>

      )}

    </AdminSessionContext.Provider>
  );

}
