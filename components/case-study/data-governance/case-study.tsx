import Link from "next/link";
import type { Locale } from "@/i18n/config";
import { getLocalizedPath } from "@/i18n/routes";
import { dgTitle,dgLead } from "@/content/case-studies/data-governance";
import { editorial,sectionIds,navigation } from "@/content/case-studies/data-governance/editorial";
import { LifecycleExplorer,RetentionSimulator } from "./explorers";
import "./case-study.css";

export default function DataGovernanceCaseStudy({locale}:{locale:Locale}){
 const fr=locale==="fr";
 return <main className="dg-case">
  <header className="dg-hero"><Link href={getLocalizedPath("work",locale)} className="dg-back">← {fr?"Retour aux réalisations":"Back to work"}</Link>
   <p className="dg-eyebrow">MBY Consulting · {fr?"Projet personnel":"Personal project"}</p>
   <h1>{dgTitle[locale]}</h1><p className="dg-lead">{dgLead[locale]}</p>
   <div className="dg-hero-meta"><span>{fr?"Module Recommandations déployé en production":"Recommendations module deployed in production"}</span><span>{fr?"Analyse d’affaires et analyse fonctionnelle":"Business & Functional Analysis"}</span><span>{fr?"Observations du 16 décembre 2026":"Observations on December 16, 2026"}</span></div>
   <Link className="dg-button" href="#engine">{fr?"Explorer le simulateur":"Explore the simulator"}</Link>
  </header>
  <nav className="dg-nav" aria-label={fr?"Sommaire de l’étude de cas":"Case study contents"}>{sectionIds.map((id,i)=><a key={id} href={"#"+id}>{navigation[locale][i]}</a>)}</nav>
  {sectionIds.map(id=><section id={id} key={id} className="dg-section">{editorial[locale][id]}{id==="life"&&<LifecycleExplorer locale={locale}/>} {id==="engine"&&<RetentionSimulator locale={locale}/>}</section>)}
  <footer className="dg-footer"><Link className="dg-button" href={getLocalizedPath("work",locale)}>{fr?"Découvrir mes autres réalisations":"Explore my other projects"}</Link></footer>
 </main>
}
