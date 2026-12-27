/** MBY Studio — T3 editorial content. No invented testimonials or client outcomes. */
import type { Locale } from "@/i18n/config";
import { dgSlug, dgTitle } from "@/content/case-studies/data-governance";

export const t3 = {
  fr: {
    tagline: "Analyse d’affaires · Analyse fonctionnelle · Systèmes ERP",
    introduction: "Je relie les besoins d’affaires, les processus et les systèmes pour rendre les opérations plus claires et les solutions plus utiles.",
    location: "Basé à Montréal · Mandats et collaborations",
    seeWork: "Explorer les réalisations", talk: "Parlons de votre besoin",
    heroEyebrow: "Portfolio professionnel · MBY Consulting",
    imagePending: "Portrait professionnel à intégrer",
    pages: {
      services: { eyebrow: "Services", title: "Donner de la clarté aux processus et aux systèmes.", lead: "Une démarche structurée pour comprendre les opérations, formaliser les besoins et préparer des améliorations réalisables." },
      work: { eyebrow: "Réalisations", title: "Études de cas en ERP, processus et données", lead: "Explorez une cartographie de systèmes manufacturiers, un module de gouvernance des données en production et un tableau de bord opérationnel." },
      about: { eyebrow: "À propos", title: "Une pratique à la croisée des opérations et des systèmes.", lead: "Mon parcours commence en analyse TI orientée gestion de la chaîne d’approvisionnement, puis évolue vers l’analyse fonctionnelle, les systèmes et la cartographie des processus." },
      recommendations: { eyebrow: "Recommandations", title: "La confiance se démontre, elle ne s’invente pas.", lead: "Découvrez les recommandations professionnelles issues de mes collaborations, vérifiées et publiées avec l’accord de leurs auteurs." },
      contact: { eyebrow: "Contact", title: "Échangeons sur vos enjeux métier et systèmes.", lead: "Décrivez brièvement votre contexte, vos objectifs ou votre besoin d’analyse. Un premier échange permettra de préciser le périmètre." },
    },
    capabilities: [
      {title:"Analyse d’affaires et fonctionnelle",description:"Clarification des besoins, ateliers, règles d’affaires, exigences et scénarios de validation."},
      {title:"Cartographie des processus et systèmes",description:"Parcours opérationnels, interactions applicatives, flux de données et points de contrôle."},
      {title:"Analyse applicative ERP",description:"Compréhension des processus, anomalies, échanges de données et impacts fonctionnels."},
      {title:"Amélioration opérationnelle",description:"Identification des irritants, priorisation et recommandations pragmatiques."},
    ],
    story: ["IT Analyst — Supply Chain Management", "Functional & Business Systems Analysis", "Systems Mapping & Process Improvement", "MBY Consulting — Independent Consulting (en développement)"],
    pending: "Aucune recommandation n’est affichée avant vérification de son authenticité et de son autorisation de publication.",
    contactNote: "Aucun formulaire n’est activé dans ce lot. Les coordonnées et le traitement des données seront validés avant publication.",
    caseStudy: "Consulter l’étude de cas", footer: "Portfolio professionnel indépendant · MBY Consulting en développement",
  },
  en: {
    tagline: "Business Analysis · Functional Analysis · ERP Systems",
    introduction: "I connect business needs, processes and systems to make operations clearer and solutions more effective.",
    location: "Montréal-based · Projects and collaborations", seeWork: "Explore selected work", talk: "Let's discuss your needs",
    heroEyebrow: "Professional portfolio · MBY Consulting", imagePending: "Professional portrait to be added",
    pages: {
      services: { eyebrow: "Services", title: "Bringing clarity to processes and systems.", lead: "A structured approach to understanding operations, defining requirements and preparing actionable improvements." },
      work: { eyebrow: "Work", title: "Case studies in ERP, processes and data", lead: "Explore a manufacturing systems map, a live data governance module and an operational dashboard." },
      about: { eyebrow: "About", title: "Working at the intersection of operations and systems.", lead: "My journey began in IT analysis for supply chain management and evolved into functional analysis, business systems and process mapping." },
      recommendations: { eyebrow: "Recommendations", title: "Trust is earned, not fabricated.", lead: "Explore professional recommendations from my past collaborations, verified and published with the consent of their authors." },
      contact: { eyebrow: "Contact", title: "Let's talk about your business and systems challenges.", lead: "Share your context, objectives or analysis needs. An initial conversation can help define a practical scope." },
    },
    capabilities: [
      {title:"Business and functional analysis",description:"Needs assessment, workshops, business rules, requirements and validation scenarios."},
      {title:"Process and systems mapping",description:"Operational journeys, application interactions, data flows and control points."},
      {title:"ERP application analysis",description:"Business workflows, incident analysis, data exchanges and functional impacts."},
      {title:"Operational improvement",description:"Identifying friction points, prioritizing opportunities and pragmatic recommendations."},
    ],
    story: ["IT Analyst — Supply Chain Management", "Functional & Business Systems Analysis", "Systems Mapping & Process Improvement", "MBY Consulting — Independent Consulting (in development)"],
    pending: "Recommendations will only be displayed after authenticity and publication permissions are verified.",
    contactNote: "No form is enabled in this batch. Contact details and data handling will be validated before publication.",
    caseStudy: "View case study", footer: "Independent professional portfolio · MBY Consulting in development",
  },
} satisfies Record<Locale, {
  tagline:string;introduction:string;location:string;seeWork:string;talk:string;heroEyebrow:string;imagePending:string;
  pages:Record<"services"|"work"|"about"|"recommendations"|"contact",{eyebrow:string;title:string;lead:string}>;
  capabilities:{title:string;description:string}[];story:string[];pending:string;contactNote:string;caseStudy:string;footer:string;
}>;

const manufacturingSlug = "manufacturing-business-systems-mapping";
const bixiSlug = "bixi-operations-dashboard";

export const featuredWorkSlugs: readonly string[] = [manufacturingSlug, dgSlug, bixiSlug];
export const innovationProjectSlug = "bluekiosk";

type WorkCardCopy = {
  title?: string;
  label: string;
  question?: string;
  summary?: string;
  link?: string;
  imageAlt?: string;
};

type WorkShowcaseCopy = {
  innovationTitle: string;
  lab: { title: string; link: string; anchor: string };
  cards: Partial<Record<string, WorkCardCopy>>;
};

export const workShowcase: Record<Locale, WorkShowcaseCopy> = {
  fr: {
    innovationTitle: "Innovation produit",
    lab: { title: "Laboratoire", link: "Explorer le laboratoire", anchor: "laboratoire" },
    cards: {
      [manufacturingSlug]: {
        title: "Cartographie des systèmes d’affaires en milieu manufacturier",
        label: "Étude conceptuelle",
        question: "Comment cartographier les échanges entre l’ERP, les achats et les autres applications avant de modifier un processus ?",
        summary: "Explorez les cartes de processus et les points de contrôle d’un scénario manufacturier conceptuel.",
        imageAlt: "Schéma des liens entre le CRM, l’ERP, les achats, la gestion de projets, les services terrain et la veille stratégique.",
      },
      [dgSlug]: {
        title: dgTitle.fr,
        label: "Projet personnel · Module en production",
        question: "Comment traduire une politique de conservation en règles et en contrôles appliqués par un système ?",
        summary: "Explorez les décisions de conservation, de protection et de purge appliquées aux recommandations sur MBY Consulting.",
        imageAlt: "Illustration du cycle de vie des données : collecte, conservation, réexamen, protection et admissibilité à la purge.",
      },
      [bixiSlug]: {
        title: "Tableau de bord opérationnel BIXI",
        label: "Démonstration Power BI",
        question: "Comment repérer les stations de vélopartage où les vélos ou les bornes risquent de manquer ?",
        summary: "Consultez les indicateurs de disponibilité, la carte des stations et les tendances horaires.",
        imageAlt: "Tableau de bord Power BI sur la disponibilité des vélos et des bornes dans les stations BIXI.",
      },
      [innovationProjectSlug]: {
        label: "Projet de startup · Phase de prototypage",
        summary: "BlueKioskTech développe un kiosque en libre-service pour la désinfection des gourdes réutilisables. Un projet pilote est envisagé après la conception et les essais du prototype.",
        link: "Découvrir le projet",
        imageAlt: "Concept de kiosque BlueKioskTech pour la désinfection des gourdes en libre-service.",
      },
      "executive-ai-english-coach": {
        label: "Apprentissage assisté par IA",
        imageAlt: "Interface du coach d’anglais professionnel assisté par intelligence artificielle.",
      },
      tripscore: {
        label: "Concept de voyage personnalisé",
        imageAlt: "Interface TripScore AI montrant un profil de voyage et des scores de compatibilité.",
      },
    },
  },
  en: {
    innovationTitle: "Product Innovation",
    lab: { title: "Lab", link: "Explore the lab", anchor: "lab" },
    cards: {
      [manufacturingSlug]: {
        label: "Conceptual case study",
        question: "How can you map the connections between the ERP, procurement and other applications before changing a process?",
        summary: "Explore process maps and control points in a conceptual manufacturing scenario.",
      },
      [dgSlug]: {
        title: dgTitle.en,
        label: "Personal project · Module in production",
        question: "How can a system apply the rules and controls defined in a retention policy?",
        summary: "Explore the data retention, protection and deletion decisions applied to professional recommendations on MBY Consulting.",
      },
      [bixiSlug]: {
        label: "Power BI demonstration",
        question: "How can you spot bike-share stations that may run short of bikes or docks?",
        summary: "Review availability indicators, the station map and hourly trends.",
      },
      [innovationProjectSlug]: {
        label: "Startup project · Prototyping stage",
        summary: "BlueKioskTech is developing a self-service kiosk for sanitizing reusable bottles. A pilot is being considered once the prototype has been built and tested.",
        link: "Explore the project",
        imageAlt: "BlueKioskTech concept for a self-service reusable bottle sanitizing kiosk.",
      },
    },
  },
};
