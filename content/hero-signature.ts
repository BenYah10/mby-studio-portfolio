import type { Locale } from "@/i18n/config";

type LocalizedText = Record<Locale, string>;
type Channel = "phone" | "mail";

type HeroProfile = {
  id: string;
  channel: Channel;
  role: LocalizedText;
  question: LocalizedText;
};

/** HERO-01-B Signature V2.6: French copy is the validated, immutable catalogue. */
export const heroProfiles = [
  {
    id: "executive", channel: "phone",
    role: { fr: "Direction générale", en: "Executive leadership" },
    question: {
      fr: "Comment améliorer notre rentabilité sans complexifier nos opérations ?",
      en: "How can we improve profitability without complicating our operations?",
    },
  },
  {
    id: "operations", channel: "mail",
    role: { fr: "Responsable des opérations", en: "Operations manager" },
    question: {
      fr: "Comment réduire les tâches manuelles qui ralentissent nos équipes ?",
      en: "How can we reduce manual tasks that slow our teams down?",
    },
  },
  {
    id: "it", channel: "phone",
    role: { fr: "Responsable TI", en: "IT manager" },
    question: {
      fr: "Comment connecter notre ERP, notre CRM et nos autres applications ?",
      en: "How can we connect our ERP, CRM and other applications?",
    },
  },
  {
    id: "data", channel: "mail",
    role: { fr: "Responsable des données", en: "Data lead" },
    question: {
      fr: "Comment fiabiliser nos données et assurer la cohérence de nos indicateurs ?",
      en: "How can we improve data reliability and ensure consistent performance indicators?",
    },
  },
  {
    id: "finance", channel: "mail",
    role: { fr: "Responsable financier", en: "Finance manager" },
    question: {
      fr: "Comment réduire les rapprochements manuels et fiabiliser nos données financières ?",
      en: "How can we reduce manual reconciliations and improve financial data reliability?",
    },
  },
  {
    id: "supply-chain", channel: "phone",
    role: { fr: "Supply chain et approvisionnement", en: "Supply chain and procurement" },
    question: {
      fr: "Comment disposer d’une visibilité fiable sur nos stocks, nos commandes et nos fournisseurs ?",
      en: "How can we gain reliable visibility into our inventory, orders and suppliers?",
    },
  },
  {
    id: "sales", channel: "mail",
    role: { fr: "Responsable commercial", en: "Sales manager" },
    question: {
      fr: "Comment centraliser les demandes clients et éviter les pertes de suivi ?",
      en: "How can we centralize customer requests and prevent missed follow-ups?",
    },
  },
  {
    id: "transformation", channel: "phone",
    role: { fr: "Projet et transformation", en: "Projects and transformation" },
    question: {
      fr: "Comment clarifier nos besoins et cadrer notre projet avant de choisir une solution ?",
      en: "How can we clarify our needs and define the project scope before choosing a solution?",
    },
  },
  {
    id: "quality", channel: "mail",
    role: { fr: "Qualité et amélioration continue", en: "Quality and continuous improvement" },
    question: {
      fr: "Comment standardiser nos processus et nos contrôles sans alourdir le travail des équipes ?",
      en: "How can we standardize processes and controls without adding to our teams’ workload?",
    },
  },
  {
    id: "hr", channel: "mail",
    role: { fr: "RH et administration", en: "HR and administration" },
    question: {
      fr: "Comment simplifier l’intégration des nouveaux employés et réduire les formalités manuelles ?",
      en: "How can we simplify employee onboarding and reduce manual administrative tasks?",
    },
  },
  {
    id: "business-user", channel: "phone",
    role: { fr: "Utilisateur métier", en: "Business user" },
    question: {
      fr: "Pourquoi devons-nous ressaisir les mêmes données plusieurs fois ?",
      en: "Why do we have to enter the same data multiple times?",
    },
  },
  {
    id: "partner", channel: "phone",
    role: { fr: "Partenaire et intégrateur", en: "Consulting and integration partner" },
    question: {
      fr: "Pouvez-vous renforcer notre équipe sur l’analyse fonctionnelle d’un mandat client ?",
      en: "Can you strengthen our team’s functional analysis capacity for a client engagement?",
    },
  },
] as const satisfies readonly HeroProfile[];

export const heroSignatureCopy = {
  fr: {
    alt: "Portrait professionnel de Mohamed Ben Yahmed, bras croisés",
    caption: "Exemples fictifs de questions d’affaires",
    phone: "Appel", mail: "Courriel",
    pause: "Mettre en pause", play: "Reprendre l’animation",
    next: "Question suivante",
    reduced: "Animation désactivée selon vos préférences de mouvement",
  },
  en: {
    alt: "Professional portrait of Mohamed Ben Yahmed, arms crossed",
    caption: "Illustrative business questions",
    phone: "Call", mail: "Email",
    pause: "Pause animation", play: "Resume animation",
    next: "Next question",
    reduced: "Animation disabled according to your motion preferences",
  },
} as const satisfies Record<Locale, Record<string, string>>;
