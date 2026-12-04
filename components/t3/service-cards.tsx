"use client";
/** MBY Consulting — accessible service cards and native modal dialogs. */
import { useId, useRef } from "react";
import type { Locale } from "@/i18n/config";
import { t3 } from "@/content/t3";
import { serviceDetails } from "@/content/service-details";
import styles from "./service-cards.module.css";

const labels = {
  fr: { more: "En savoir plus", close: "Fermer", scope: "Domaines d’intervention", deliverables: "Livrables types", keywords: "Mots-clés" },
  en: { more: "Learn more", close: "Close", scope: "Areas of expertise", deliverables: "Typical deliverables", keywords: "Keywords" },
};

type CardProps = { locale: Locale; index: number };

function ServiceCard({ locale, index }: CardProps) {
  const card = t3[locale].capabilities[index];
  const detail = serviceDetails[locale][index];
  const copy = labels[locale];
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  function open() {
    const element = dialog.current;
    if (!element || element.open) return;
    element.showModal();
    close.current?.focus();
  }

  return (
    <article className={`t3-card ${styles.card}`}>
      <h3 id={`${id}-card`}>{card.title}</h3>
      <p>{card.description}</p>
      <button ref={trigger} type="button" className={styles.trigger}
        aria-haspopup="dialog" aria-labelledby={`${id}-more ${id}-card`} onClick={open}>
        <span id={`${id}-more`}>{copy.more}</span><span aria-hidden="true">→</span>
      </button>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby={`${id}-title`}
        onClose={() => trigger.current?.focus()}>
        <div className={styles.header}>
          <h2 id={`${id}-title`}>{card.title}</h2>
          <button ref={close} type="button" className={styles.close} aria-label={copy.close}
            onClick={() => dialog.current?.close()}>×</button>
        </div>
        <div className={styles.body}>
          <p>{detail.description}</p>
          <h3>{copy.scope}</h3>
          <ul>{detail.scope.map(item => <li key={item}>{item}</li>)}</ul>
          <section className={styles.deliverables}>
            <h3>{copy.deliverables}</h3><p>{detail.deliverables}</p>
          </section>
          <h3>{copy.keywords}</h3>
          <ul className={styles.keywords}>{detail.keywords.map(item => <li key={item}>{item}</li>)}</ul>
        </div>
        <div className={styles.footer}>
          <button type="button" className={styles.done} onClick={() => dialog.current?.close()}>{copy.close}</button>
        </div>
      </dialog>
    </article>
  );
}

export function ServiceCards({ locale }: { locale: Locale }) {
  return <div className="t3-cards">{t3[locale].capabilities.map((item, index) =>
    <ServiceCard key={item.title} locale={locale} index={index} />)}</div>;
}
