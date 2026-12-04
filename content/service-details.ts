/** MBY Consulting — localized service detail content; illustrative deliverables. */
import type { Locale } from "@/i18n/config";

type ServiceDetail = { description: string; scope: string[]; deliverables: string; keywords: string[] };

export const serviceDetails = {
  "fr": [
    {
      "description": "Analyser les besoins métier et les traduire en exigences fonctionnelles exploitables par les équipes TI, de la définition du besoin à la validation de la solution.",
      "scope": [
        "Collecte des besoins et ateliers avec les parties prenantes",
        "Exigences fonctionnelles, règles d’affaires et analyse des écarts",
        "User stories, critères d’acceptation et analyse d’impact",
        "Tests fonctionnels, UAT et suivi des anomalies"
      ],
      "deliverables": "Spécifications fonctionnelles, matrices de traçabilité, scénarios de tests et documentation métier.",
      "keywords": [
        "Business Analysis",
        "Requirements Engineering",
        "Agile",
        "UAT",
        "User Stories",
        "Gap Analysis"
      ]
    },
    {
      "description": "Modéliser les processus opérationnels et les interactions applicatives pour clarifier les responsabilités, les dépendances et les échanges de données.",
      "scope": [
        "Cartographie AS-IS et TO-BE, modélisation BPMN selon le besoin",
        "Processus de bout en bout et interactions ERP, CRM et BI",
        "Flux de données, interfaces et points de contrôle",
        "Identification des responsabilités et dépendances"
      ],
      "deliverables": "Cartographies de processus, diagrammes de flux, inventaires applicatifs et matrices de responsabilités.",
      "keywords": [
        "BPMN",
        "Process Mapping",
        "System Mapping",
        "Data Flow",
        "RACI",
        "AS-IS / TO-BE"
      ]
    },
    {
      "description": "Accompagner l’analyse fonctionnelle des ERP et applications métier, en mettant l’accent sur les processus, les anomalies et les échanges de données.",
      "scope": [
        "Processus d’approvisionnement, P2P, stocks et Supply Chain",
        "Analyse des anomalies, règles de gestion et impacts fonctionnels",
        "Validation des interfaces et données, requêtes SQL de diagnostic",
        "Accompagnement fonctionnel des migrations et tests d’intégration"
      ],
      "deliverables": "Analyses fonctionnelles, dossiers d’anomalies, matrices de correspondance et scénarios de validation ERP.",
      "keywords": [
        "ERP",
        "Oracle",
        "SAP",
        "SAGE",
        "P2P",
        "SQL",
        "Data Integration"
      ]
    },
    {
      "description": "Identifier les opportunités d’amélioration des processus et des systèmes pour réduire les irritants, renforcer la qualité des données et améliorer la performance.",
      "scope": [
        "Identification des irritants et goulots d’étranglement",
        "Analyse des causes racines et priorisation des améliorations",
        "Définition et suivi des KPI, tableaux de bord Power BI",
        "Identification des opportunités d’automatisation et analyse de faisabilité"
      ],
      "deliverables": "Diagnostic opérationnel, indicateurs de performance, recommandations et feuille de route d’amélioration.",
      "keywords": [
        "Continuous Improvement",
        "Root Cause Analysis",
        "KPI",
        "Power BI",
        "Automation",
        "Data Quality"
      ]
    }
  ],
  "en": [
    {
      "description": "Translate business needs into actionable functional requirements for IT teams, from needs assessment through solution validation.",
      "scope": [
        "Requirements elicitation and stakeholder workshops",
        "Functional requirements, business rules and gap analysis",
        "User stories, acceptance criteria and impact analysis",
        "Functional testing, UAT and defect tracking"
      ],
      "deliverables": "Functional specifications, traceability matrices, test scenarios and business documentation.",
      "keywords": [
        "Business Analysis",
        "Requirements Engineering",
        "Agile",
        "UAT",
        "User Stories",
        "Gap Analysis"
      ]
    },
    {
      "description": "Model operational processes and application interactions to clarify responsibilities, dependencies and data exchanges.",
      "scope": [
        "AS-IS and TO-BE mapping, BPMN where appropriate",
        "End-to-end processes and ERP, CRM and BI interactions",
        "Data flows, interfaces and control points",
        "Responsibility and dependency analysis"
      ],
      "deliverables": "Process maps, flow diagrams, application inventories and responsibility matrices.",
      "keywords": [
        "BPMN",
        "Process Mapping",
        "System Mapping",
        "Data Flow",
        "RACI",
        "AS-IS / TO-BE"
      ]
    },
    {
      "description": "Support functional analysis of ERP and business applications with a focus on workflows, incidents and data exchanges.",
      "scope": [
        "Procurement, P2P, inventory and supply chain processes",
        "Incident analysis, business rules and functional impacts",
        "Interface and data validation, SQL diagnostic queries",
        "Functional support for migrations and integration testing"
      ],
      "deliverables": "Functional analyses, incident reports, mapping matrices and ERP validation scenarios.",
      "keywords": [
        "ERP",
        "Oracle",
        "SAP",
        "SAGE",
        "P2P",
        "SQL",
        "Data Integration"
      ]
    },
    {
      "description": "Identify process and system improvement opportunities to reduce operational friction, strengthen data quality and improve performance.",
      "scope": [
        "Identification of friction points and bottlenecks",
        "Root cause analysis and improvement prioritization",
        "KPI definition and monitoring, Power BI dashboards",
        "Automation opportunity assessment and feasibility analysis"
      ],
      "deliverables": "Operational assessments, performance indicators, recommendations and improvement roadmaps.",
      "keywords": [
        "Continuous Improvement",
        "Root Cause Analysis",
        "KPI",
        "Power BI",
        "Automation",
        "Data Quality"
      ]
    }
  ]
} satisfies Record<Locale, ServiceDetail[]>;
