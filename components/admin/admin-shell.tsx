'use client';
import {useAdminBusinessEnvironment} from "./admin-business-environment";
/** D02 — isolated, fictional UI. No API calls or real mutations. */
import { useEffect, useState } from 'react';
import { LayoutDashboard, MessageSquare, Mail, Bell, History, Archive, Server, Shield, Settings, Menu } from 'lucide-react';
import { zones, formatDate, type Zone, type Language } from '@/lib/admin/preferences';
import {
  useAdminSessionPresentation,
} from "./admin-session-context";

import AdminRecommendations, {
  useRecommendations,
} from "./admin-recommendations";

import AdminHistory from "./admin-history";
import AdminNotifications from "./admin-notifications";
import AdminRetention from "./admin-retention";
import AdminInfrastructure from "./admin-infrastructure";

const icons = [LayoutDashboard, MessageSquare, Mail, Bell, History, Archive, Server, Shield, Settings];
const copy = {
 fr:{nav:['Vue d’ensemble','Recommandations','Contact','Notifications','Historique','Conservation','Infrastructure','Sécurité','Paramètres'],private:'Administration privée',demo:'DÉMO LOCALE — DONNÉES FICTIVES',off:'Contact public désactivé',intro:'Pilotage administratif',cards:['Recommandations publiées','Demandes de contact','État des recommandations','Formulaire Contact'],values:['4','3','Démo','OFF'],modules:'Modules opérationnels',services:'Services techniques',budget:'Budget mensuel de référence',prefs:'Préférences de présentation',zone:'Fuseau d’affichage',language:'Langue d’administration',flags:'Flags — lecture seule',future:'Non souscrit',pending:'Module à implémenter dans un lot ultérieur. Aucune opération réelle disponible.',sample:'Horodatage fictif',menu:'Navigation',status:'Préférences de session uniquement',local:'Aucun accès Production',planned:'Prévu',save:'Appliquer',reset:'Réinitialiser'},
 en:{nav:['Overview','Recommendations','Contact','Notifications','History','Retention','Infrastructure','Security','Settings'],private:'Private administration',demo:'LOCAL DEMO — FICTIONAL DATA',off:'Public contact disabled',intro:'Administrative oversight',cards:['Published recommendations','Contact requests','Recommendations status','Contact form'],values:['4','3','Demo','OFF'],modules:'Operational modules',services:'Technical services',budget:'Reference monthly budget',prefs:'Display preferences',zone:'Display time zone',language:'Administration language',flags:'Read-only flags',future:'Not subscribed',pending:'Module to be implemented in a later work package. No real operations available.',sample:'Fictional timestamp',menu:'Navigation',status:'Session display preferences only',local:'No production access',planned:'Planned',save:'Apply',reset:'Reset'}
} as const;
export default function AdminShell(){
 const environment=useAdminBusinessEnvironment();
 const [section,setSection]=useState(0); const [demoLang,setDemoLang]=useState<Language>('fr');
  const session = useAdminSessionPresentation();
  const lang = session?.language ?? demoLang;
  const setLang = session?.setLanguage ?? setDemoLang;
  const recommendations = useRecommendations(
    session !== null,
    lang
  ); const [zone,setZone]=useState<Zone>('America/Toronto'); const [open,setOpen]=useState(false); const t=copy[lang];
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 return <div className="adm-shell"><aside className={'adm-sidebar '+(open?'adm-open':'')}><div className="adm-brand">MBY Consulting<small>{t.private}</small></div><nav aria-label={t.menu}>{t.nav.map((name,i)=>{const Icon=icons[i];return <button key={i} type="button" aria-current={section===i?'page':undefined} onClick={()=>{setSection(i);setOpen(false);}}><Icon size={18}/>{name}</button>})}</nav><p className="adm-local">{environment === "test" ? t.local : "Production"}</p></aside><div className="adm-main"><header><button className="adm-menu" aria-label={t.menu} aria-expanded={open} onClick={()=>setOpen(!open)}><Menu/></button><strong>MBY Consulting / {lang==='fr'?'Administration':'Administration'}</strong><div className="adm-header-actions">
  <a
    className="adm-portfolio-link"
    href={`/${lang}/`}
    target="_blank"
    rel="noopener noreferrer"
  >
    {lang === 'fr' ? 'Accéder au portfolio' : 'Open portfolio'} ↗
  </a>
  <span className="adm-tag">{t.off}</span>

  {session && (

    <>
      <span className="adm-session-tag">
        AAL2 — {environment === "test" ? "Test" : "Production"}
      </span>

      <button
        type="button"
        className="adm-header-logout"
        disabled={session.busy}
        onClick={session.logout}
      >
        {session.busy
          ? lang === "fr"
            ? "Déconnexion..."
            : "Signing out..."
          : lang === "fr"
            ? "Se déconnecter"
            : "Sign out"}
      </button>
    </>

  )}
</div></header><main><div className="adm-banner">
    {session
      ? lang === "fr"
        ? `ENVIRONNEMENT ${environment.toUpperCase()} — DONNÉES SUPABASE`
        : `${environment.toUpperCase()} ENVIRONMENT — SUPABASE DATA`
      : t.demo}
  </div>

  {session?.message && (
    <p role="status" className="adm-session-notice">
      {session.message}
    </p>
  )}<h1>{t.nav[section]}</h1><p>
    {section === 0
      ? t.intro
      : section === 8
        ? t.status
        : section === 1 && session
          ? lang === "fr"
            ? "Consultation des recommandations professionnelles"
            : "Professional recommendation management"
          : section === 3 && session
            ? lang === "fr" ? "Suivi des notifications professionnelles" : "Professional notification monitoring"
            : section === 4 && session
              ? lang === "fr" ? "Traçabilité des opérations administratives" : "Administrative audit trail"
              : section === 5 && session
                ? lang === "fr" ? "Supervision du cycle de vie des données" : "Data lifecycle oversight"
                : section === 6 && session ? (lang === "fr" ? "Gestion des services et suivi budgétaire" : "Service management and budget tracking") : t.pending}
  </p>
 {section===0&&<><div className="adm-grid">{t.cards.map((c,i)=><article className="adm-card" key={c}><h2>{c}</h2><div className="adm-number">{session
    ? [
        recommendations.data?.summary.published ?? "—",
        "—",
        recommendations.loading
          ? "..."
          : recommendations.data
            ? lang === "fr"
              ? "Modération"
              : "Moderation"
            : lang === "fr"
              ? "Indisponible"
              : "Unavailable",
        "OFF"
      ][i]
    : t.values[i]}</div></article>)}</div><div className="adm-grid"><article className="adm-card"><h2>{t.modules}</h2>{[1,2,3,4,5,6].map(i=><button className="adm-link" key={i} onClick={()=>setSection(i)}>{t.nav[i]} →</button>)}</article><article className="adm-card"><h2>{t.services}</h2>{['Supabase PostgreSQL','Upstash Redis','Resend','Cloudflare Turnstile','Vercel'].map(s=><div className="adm-line" key={s}>{s}<span>—</span></div>)}</article></div></>}
 {section===6&& (session ? <AdminInfrastructure language={lang} zone={zone}/> : <article className="adm-card"><h2>{t.budget}</h2><p>{lang==="fr"?"Connexion administrative requise pour consulter le registre réel.":"Administrative sign-in required to view the actual register."}</p></article>)}
 {section===8&&<><article className="adm-card"><h2>{t.prefs}</h2><label htmlFor="adm-zone">{t.zone}</label><select id="adm-zone" value={zone} onChange={e=>setZone(e.target.value as Zone)}>{zones.map(z=><option key={z}>{z}</option>)}</select><label htmlFor="adm-lang">{t.language}</label><select id="adm-lang" value={lang} onChange={e=>setLang(e.target.value as Language)}><option value="fr">Français</option><option value="en">English</option></select><p>{t.sample}: {formatDate('2026-12-01T19:00:00Z',lang,zone)}</p><button className="adm-link" onClick={()=>{setLang('fr');setZone('America/Toronto');}}>{t.reset}</button></article><article className="adm-card"><h2>{t.flags}</h2><div className="adm-line">{t.nav[2]}<strong>OFF</strong></div><div className="adm-line">Microsoft 365<span>{t.future}</span></div></article></>}
 {section === 1 && session && (
    <AdminRecommendations
      language={lang}
      zone={zone}
      model={recommendations}
    />
  )}

  {section === 3 && session && <AdminNotifications language={lang} zone={zone}/> }
  {section === 4 && session && <AdminHistory language={lang} zone={zone}/> }
  {section === 5 && session && <AdminRetention language={lang} zone={zone}/> }
  {![0,6,8].includes(section)&&
    !([1,3,4,5].includes(section) && session)&&<article className="adm-card"><h2>{t.planned}</h2><p>{t.pending}</p></article>}
 </main></div></div>;
}
