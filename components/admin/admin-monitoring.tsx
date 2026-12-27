"use client";
import {useAdminBusinessEnvironment} from "./admin-business-environment";
/** ADM-11-C03 — Shared bilingual monitoring workspace. No mutations or polling. */
import {useEffect,useId,useRef,useState,type FormEvent} from "react";
import {formatDate,zonedDayStart,nextCalendarDay,type Language,type Zone} from "@/lib/admin/preferences";
import {initial,modules,outcomes,statuses,events,languages,historyCounts,notificationCounts,parseFilters,parsePage,type Kind,type Filters,type Page} from "@/lib/admin/admin-monitoring-contract";
const labels:Record<string,[string,string]>={
 "budget.invoice_uploaded": ["Facture téléversée", "Invoice uploaded"],
 "budget.invoice_view_authorized": ["Consultation de facture autorisée", "Invoice view authorized"],
 "budget.invoice_download_authorized": ["Téléchargement de facture autorisé", "Invoice download authorized"],
 infrastructure_invoice: ["Facture fournisseur", "Supplier invoice"],
 original_pdf: ["PDF original", "Original PDF"],
 all:["Tous / Toutes","All"],total:["Total","Total"],success:["Réussis","Successful"],denied:["Refusés","Denied"],failure:["Échecs","Failures"],moderationSuccess:["Opérations de modération","Moderation operations"],pending:["En attente","Pending"],processing:["En traitement","Processing"],sent:["Envoyées","Sent"],failed:["En échec","Failed"],cancelled:["Annulées","Cancelled"],expired:["Expirées (dont échecs)","Expired (subset of failed)"],recommendations:["Recommandations","Recommendations"],security:["Sécurité","Security"],administration:["Administration","Administration"],contacts:["Contact","Contacts"],infrastructure:["Infrastructure","Infrastructure"],retention:["Conservation","Retention"],notifications:["Notifications","Notifications"],other:["Autre","Other"],fr:["Français","French"],en:["Anglais","English"],submission_received:["Réception","Submission received"],recommendation_published:["Publication","Recommendation published"],recommendation_withdrawn:["Retrait","Recommendation withdrawn"],"recommendation.start_review":["Début de l'examen","Review started"],"recommendation.approve":["Approbation","Approval"],"recommendation.reject":["Rejet","Rejection"],"recommendation.publish":["Publication","Publication"],"recommendation.withdraw":["Retrait","Withdrawal"],"admin.session.created":["Session ouverte","Session created"],"admin.session.revoked":["Session fermée","Session revoked"],"admin.credentials.initialized":["Identifiants de session initialisés","Session credentials initialized"],"admin.user.activated":["Administrateur activé","Administrator activated"],"administrator.bootstrap":["Initialisation administrateur","Administrator bootstrap"],"mfa.verification.succeeded":["Vérification MFA réussie","MFA verification succeeded"],"mfa.session.created":["Session MFA ouverte","MFA session created"],"mfa.session.completed":["Session MFA terminée","MFA session completed"],notification_expired:["Notification expirée","Notification expired"],notification_ineligible:["Notification non admissible","Notification ineligible"],attempt_limit_reached:["Limite de tentatives atteinte","Attempt limit reached"],processing_lease_expired:["Réservation expirée","Processing lease expired"],logout:["Déconnexion","Logout"],idle_timeout:["Inactivité","Idle timeout"],security_policy:["Politique de sécurité","Security policy"]};
export default function AdminMonitoring({kind,language,zone}:{kind:Kind;language:Language;zone:Zone}){
 const fr=language==="fr", history=kind==="history";
 const environment=useAdminBusinessEnvironment();
 const tr=(a:string,b:string)=>fr?a:b;
 const label=(v:string)=>labels[v]?.[fr?0:1]??v;
 const [draft,setDraft]=useState<Filters>(initial);
 const [from,setFrom]=useState("");const [to,setTo]=useState("");
 const [request,setRequest]=useState<Filters>(initial);
 const [result,setResult]=useState<{request:Filters;page:Page|null;error:string|null}|null>(null);
 const [invalid,setInvalid]=useState(false);
 const [customEvent,setCustomEvent]=useState(false);
 const [selected,setSelected]=useState<{request:Filters;item:Page["items"][number]}|null>(null);
 useEffect(()=>{
  const controller=new AbortController();let disposed=false;
  async function load(){try{
   const r=await fetch(`/admin/api/${kind}/read/`,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json"},body:JSON.stringify(request),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(30000)])});
   if(disposed)return;
   if(r.status===401||r.status===409){window.location.replace((r.status===401?"/admin/login/":"/admin/session/recover/")+"?lang="+language);return;}
   if(r.status===403){setResult({request,page:null,error:"denied"});return;}
   if(!r.ok)throw new Error("Read unavailable");
   const value:unknown=await r.json();if(disposed)return;
   if(!value||typeof value!=="object"||!("code" in value)||value.code!=="MONITORING_READY")throw new Error("Invalid envelope");
   const page=parsePage(kind,value,request);if(!page)throw new Error("Invalid page");
   setResult({request,page,error:null});
  }catch{if(!disposed)setResult({request,page:null,error:"unavailable"});}}
  void load();return()=>{disposed=true;controller.abort();};
 },[kind,language,request]);
 const current=result?.request===request?result:null;const page=current?.page;const loading=current===null;
 const displayDate=(v:string|null)=>v?formatDate(v,language,zone):"—";
 function apply(e:FormEvent<HTMLFormElement>){e.preventDefault();try{
  // Inclusive local calendar days; convert to half-open UTC range (DST aware).
  const start=from?zonedDayStart(from,zone):null;
  const end=to?zonedDayStart(nextCalendarDay(to),zone):null;
  const next=parseFilters(kind,{...draft,third:draft.third.trim()||"all",from:start?.toISOString()??null,to:end?.toISOString()??null,offset:0});
  if(!next)throw new Error("Invalid filters");setInvalid(false);setRequest(next);
 }catch{setInvalid(true);}}
 function reset(){setCustomEvent(false);setDraft({...initial});setFrom("");setTo("");setInvalid(false);setRequest({...initial});}
 function select(field:"first"|"second"|"third",name:string,options:string[]){return <div><label htmlFor={`adm-monitor-${field}`}>{name}</label><select id={`adm-monitor-${field}`} value={draft[field]} onChange={e=>setDraft(d=>({...d,[field]:e.target.value}))}>{options.map(v=><option key={v} value={v}>{label(v)}</option>)}</select></div>;}
 return <section aria-label={history?tr("Historique administratif","Administrative history"):tr("Notifications","Notifications")}>
  <p className="adm-detail-meta">{tr("Indicateurs globaux, indépendants des filtres. Lecture seule.","Global totals, independent of filters. Read only.")}</p>
  <div className="adm-rec-indicators">{(history?historyCounts:notificationCounts.filter(k=>k!=="expired")).map(k=><article className="adm-card" key={k}><h2>{label(k)}</h2><div className="adm-number">{page?.summary[k]??"—"}</div>{!history&&k==="failed"&&<small className="adm-monitor-expired">{tr("Dont expirées : ","Including expired: ")}{page?.summary.expired??"—"}</small>}</article>)}</div>
  {!history&&<article className="adm-card"><h2>{tr("État du moteur","Worker status")}</h2><p>{tr("File PostgreSQL consultable. Disponibilité du worker et de Resend non vérifiée en direct.","PostgreSQL queue readable. Worker and Resend availability not checked live.")}</p></article>}
  <article className="adm-card"><div className="adm-rec-heading"><h2>{history?tr("Journal administratif","Administrative log"):tr("Journal des notifications","Notification log")}</h2><button type="button" className="adm-rec-button" disabled={loading} onClick={()=>setRequest(r=>({...r}))}>{tr("Actualiser","Refresh")}</button></div>
   <p className="adm-detail-meta">{tr("Fuseau des filtres : ","Filter time zone: ")}{zone}</p>
  <form className="adm-rec-filters" onSubmit={apply}>
   {select("first",history?tr("Module","Module"):tr("Statut","Status"),history?modules:statuses)}
   {select("second",history?tr("Résultat","Outcome"):tr("Événement","Event"),history?outcomes:events)}
   {history?<div><label htmlFor="adm-monitor-event">{tr("Événement","Event")}</label><select id="adm-monitor-event" value={customEvent?"__custom":draft.third} onChange={e=>{const value=e.target.value;setCustomEvent(value==="__custom");setDraft(d=>({...d,third:value==="__custom"?"":value}));}}>{["all",...Object.keys(labels).filter(k=>/^(recommendation\.|admin\.|administrator\.|mfa\.)/.test(k))].map(v=><option key={v} value={v}>{label(v)}</option>)}<option value="__custom">{tr("Autre code exact…","Other exact code…")}</option></select>{customEvent&&<><label htmlFor="adm-monitor-event-custom">{tr("Code exact","Exact code")}</label><input id="adm-monitor-event-custom" required maxLength={100} value={draft.third} onChange={e=>setDraft(d=>({...d,third:e.target.value}))}/></>}</div>:select("third",tr("Langue","Language"),languages)}
   <div><label htmlFor="adm-monitor-from">{tr("Du (date locale)","From (local date)")}</label><input id="adm-monitor-from" type="date" value={from} onChange={e=>setFrom(e.target.value)}/></div>
   <div><label htmlFor="adm-monitor-to">{tr("Au inclus (date locale)","Through (local date)")}</label><input id="adm-monitor-to" type="date" value={to} onChange={e=>setTo(e.target.value)}/></div>
   <div className="adm-rec-filter-actions"><button type="submit" className="adm-rec-button adm-rec-primary">{tr("Appliquer","Apply")}</button><button type="button" className="adm-rec-button" onClick={reset}>{tr("Réinitialiser","Reset")}</button></div>
  </form>
  {invalid&&<p role="alert" className="adm-rec-error">{tr("Filtres invalides.","Invalid filters.")}</p>}
  {loading&&<p role="status">{tr(`Chargement des données Supabase ${environment === "test" ? "Test" : "Production"}...`,`Loading Supabase ${environment === "test" ? "Test" : "Production"} data...`)}</p>}
  {current?.error&&<p role="alert" className="adm-rec-error">{current.error==="denied"?tr("Permission requise.","Required permission missing."):tr("Données temporairement indisponibles.","Data temporarily unavailable.")}</p>}
  {page&&<><div className="adm-rec-table-scroll" role="region" tabIndex={0} aria-label={tr("Journal","Log")}><table className="adm-rec-table"><thead><tr>{[tr("Événement","Event"),history?tr("Module","Module"):tr("Langue","Language"),tr("Date","Date"),history?tr("Résultat","Outcome"):tr("Statut","Status"),tr("Détails","Details")].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{page.items.map(item=>{const audit="eventCode" in item;const status=audit?item.outcome:item.status;return <tr key={item.id}><td><strong>{label(audit?item.eventCode:item.eventType)}</strong><small>{audit?item.eventCode:item.eventType}</small></td><td>{label(audit?item.module:item.language)}</td><td>{displayDate(item.createdAt)}</td><td><span className={`adm-rec-status adm-monitor-${status}`}>{label(status)}</span></td><td><button type="button" className="adm-rec-button" aria-haspopup="dialog" onClick={()=>setSelected({request,item})}>{tr("Consulter","View")}</button></td></tr>;})}{page.items.length===0&&<tr><td colSpan={5}>{tr("Aucun résultat.","No results.")}</td></tr>}</tbody></table></div>
  <div className="adm-rec-pagination"><span>{page.items.length?`${page.offset+1}–${page.offset+page.items.length}`:"0"} / {page.totalMatches}</span><div className="adm-rec-filter-actions"><button type="button" className="adm-rec-button" disabled={page.offset===0} onClick={()=>setRequest(r=>({...r,offset:Math.max(0,r.offset-r.limit)}))}>{tr("Précédent","Previous")}</button><button type="button" className="adm-rec-button" disabled={page.offset+page.limit>=page.totalMatches||page.offset+page.limit>100000} onClick={()=>setRequest(r=>({...r,offset:r.offset+r.limit}))}>{tr("Suivant","Next")}</button></div></div></>}
   {page&&selected?.request===request&&<MonitoringDetail key={selected.item.id} item={selected.item} language={language} zone={zone} onClose={()=>setSelected(null)}/>}
  <p className="adm-rec-notice">{tr(`Supabase ${environment === "test" ? "Test" : "Production"} — affichage des dates : `,`Supabase ${environment === "test" ? "Test" : "Production"} — display time zone: `)}{zone}</p></article></section>;
}

/** Read-only detail modal; no new fetch or mutation. Native focus isolation. */
function MonitoringDetail({item,language,zone,onClose}:{item:Page["items"][number];language:Language;zone:Zone;onClose:()=>void}) {
 const fr=language==="fr";
 const tr=(a:string,b:string)=>fr?a:b;
 const label=(v:string)=>labels[v]?.[fr?0:1]??v;
 const displayDate=(v:string|null)=>v?formatDate(v,language,zone):"—";
 const audit="eventCode" in item;
 const dialogRef=useRef<HTMLDialogElement>(null);
 const closeRef=useRef<HTMLButtonElement>(null);
 const titleId=useId();
 useEffect(()=>{
  const dialog=dialogRef.current;if(!dialog)return;
  const previous=document.activeElement;
  if(!dialog.open)dialog.showModal();
  closeRef.current?.focus();
  return()=>{if(dialog.open)dialog.close();if(previous instanceof HTMLElement&&previous.isConnected)previous.focus();};
 },[]);
 return <dialog ref={dialogRef} className="adm-confirmation-dialog adm-monitor-dialog" aria-labelledby={titleId} onCancel={e=>{e.preventDefault();onClose();}}>
  <div className="adm-confirmation-content">
   <header className="adm-confirmation-header"><h2 id={titleId}>{label(audit?item.eventCode:item.eventType)}</h2><button type="button" className="adm-confirmation-close" aria-label={tr("Fermer","Close")} onClick={onClose}>×</button></header>
   <div className="adm-confirmation-body"><p className="adm-detail-meta">{audit?item.eventCode:item.eventType} · {displayDate(item.createdAt)} · {label(audit?item.outcome:item.status)}</p><dl className="adm-monitor-details"><dt>ID</dt><dd>{item.id}</dd>{audit?<><dt>{tr("Acteur (identifiant)","Actor (ID)")}</dt><dd>{item.actorId??"—"}</dd><dt>{tr("Objet","Object")}</dt><dd>{item.objectType??"—"} {item.objectId??""}</dd><dt>{tr("Motif","Reason")}</dt><dd>{item.reasonCode?label(item.reasonCode):"—"}</dd></>:<><dt>{tr("Soumission","Submission")}</dt><dd>{item.submissionId}</dd><dt>{tr("Tentatives","Attempts")}</dt><dd>{item.attemptCount} / 3</dd><dt>{tr("Mise à jour","Updated")}</dt><dd>{displayDate(item.updatedAt)}</dd><dt>{tr("Prochaine tentative","Next attempt")}</dt><dd>{displayDate(item.nextAttemptAt)}</dd><dt>{tr("Traitement commencé","Processing started")}</dt><dd>{displayDate(item.processingStartedAt)}</dd><dt>{tr("Envoyée le","Sent at")}</dt><dd>{displayDate(item.sentAt)}</dd><dt>{tr("Motif technique","Technical reason")}</dt><dd>{item.errorCode?label(item.errorCode):"—"}</dd></>}</dl></div>
   <footer className="adm-confirmation-footer"><button ref={closeRef} type="button" className="adm-confirmation-cancel" onClick={onClose}>{tr("Fermer","Close")}</button></footer>
  </div>
 </dialog>;
}
