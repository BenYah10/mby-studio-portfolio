import type { CaseStudy } from "@/types/case-study";
export const dgSlug = "data-governance-lifecycle-management";
export const dgTitle = { fr:"Gouvernance des données et gestion du cycle de vie", en:"Data Governance & Data Lifecycle Management" };
export const dgLead = { fr:"De la politique de conservation à la supervision opérationnelle : transformer les besoins d’affaires en règles, contrôles et indicateurs.", en:"From retention policy to operational monitoring: translating business needs into rules, controls and indicators." };
export const dgCaseStudyEn: CaseStudy = {projectSlug:dgSlug,headline:dgTitle.en,introduction:dgLead.en,timeline:"2026",technologies:["Business Analysis","Data Governance","Data Lifecycle Management"],sections:[]};
export const dgCaseStudyFr: CaseStudy = {...dgCaseStudyEn,headline:dgTitle.fr,introduction:dgLead.fr};
