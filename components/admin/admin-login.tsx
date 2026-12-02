"use client";

/**
 * MBY Consulting - Bilingual administrative login
 *
 * ADM-UI.04 / D03.03-C03
 * Presentation layer only.
 * No credentials are submitted during this phase.
 */

import { useState } from "react";
import { ShieldCheck, ArrowLeft, LockKeyhole } from "lucide-react";

import styles from "./admin-login.module.css";

type Language = "fr" | "en";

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
    disabled: "Authentification indisponible pendant la configuration.",
    back: "Retour au portfolio",
    preview: "Interface de démonstration — Test",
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
    disabled: "Authentication unavailable during configuration.",
    back: "Return to portfolio",
    preview: "Interface preview — Test",
  },
} as const;

export default function AdminLogin() {
  const [language, setLanguage] = useState<Language>("fr");
  const t = copy[language];

  return (
    <main className={styles.page} lang={language}>
      <aside className={styles.brandPanel}>
        <div>
          <div className={styles.brand}>MBY Consulting</div>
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

          <h1 className={styles.title}>{t.title}</h1>
          <p className={styles.description}>
            {t.description}
          </p>

          {/* Preview only: no form submission or credentials. */}
          <div className={styles.fields}>
            <label htmlFor="admin-email">{t.email}</label>
            <input
              id="admin-email"
              type="email"
              placeholder="nom@example.com"
              autoComplete="off"
              disabled
            />

            <label htmlFor="admin-password">
              {t.password}
            </label>
            <input
              id="admin-password"
              type="password"
              placeholder="••••••••••••"
              autoComplete="off"
              disabled
            />

            <button
              type="button"
              className={styles.submit}
              disabled
            >
              <LockKeyhole size={16} aria-hidden="true" />
              {t.signIn}
            </button>
          </div>

          <p className={styles.notice} role="status">
            {t.disabled}
          </p>

          <a
            className={styles.back}
            href={`/${language}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            {t.back}
          </a>

          <div className={styles.preview}>
            {t.preview}
          </div>
        </div>
      </section>
    </main>
  );
}
