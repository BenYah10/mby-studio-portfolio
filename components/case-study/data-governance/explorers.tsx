"use client";
import { useEffect, useRef, useState } from "react";
import { CircleAlert, ShieldCheck } from "lucide-react";
import type { Locale } from "@/i18n/config";
import { statuses } from "./retention-model.mjs";
import { base, scenarios, evaluateCase, shift, type CaseInput, type CaseResult, type Scenario } from "./case-model.mjs";

const copy={
 fr:{
  scenario:"Choisir un scénario fictif", scenarios:["Soumission en traitement","Recommandation rejetée","Publication à réexaminer","Retrait avec gel actif","Gel levé après échéance (hypothèse)","Approbation sans publication"],
  examples:["Une recommandation reçue le 5 décembre reste conservée jusqu’au 5 mars, sauf événement applicable.","Une recommandation rejetée le 1er janvier reçoit une nouvelle échéance au 31 janvier.","Le réexamen annuel est dépassé : la publication active reste protégée.","Le dossier retiré a un gel actif. Même si le réexamen du gel est dépassé, il reste protégé.","Si un gel était levé le 15 février, un dossier arrivé à échéance le 31 janvier et non publié deviendrait éligible.","Une recommandation approuvée mais non publiée ne bénéficie pas, par ce seul statut, d’une protection."],
  steps:["Collecte","Instruction","Décision métier","Conservation","Situation finale"],
  descriptions:["Un dossier est créé pour une finalité définie.","Le dossier est examiné ; une approbation ne protège pas à elle seule.","Le statut métier détermine la règle de délai applicable.","Les dates et exceptions sont examinées séparément.","La décision d’éligibilité ne prouve pas une suppression."],
  prev:"Précédent",next:"Suivant",restart:"Recommencer",stage:"Étape",
  status:"Statut métier",statusNames:["En attente","En examen","Approuvée non publiée","Publiée","Rejetée","Retirée"],
  reference:"Date de création ou de rejet/retrait",evaluation:"Date d’évaluation",pub:"Publication active associée",pubDate:"Date de publication ou dernier réexamen confirmé",hold:"Gel actif",holdDate:"Date du gel ou dernier réexamen",holdReview:"Date de réexamen du gel (facultative)",due:"Échéance de conservation",review:"Réexamen de publication",holdReviewLabel:"Réexamen du gel",reviewDue:"Réexamen atteint ou dépassé ; protection maintenue",reviewNear:"Réexamen à effectuer dans les 30 jours ; protection maintenue",
  states:{protected:"Protégé",eligible:"Éligible selon le modèle",near:"Échéance proche",scheduled:"Conservation programmée"},
  stateHelp:{protected:"Une publication active ou un gel bloque la purge.",eligible:"L’échéance est atteinte et aucune protection n’est active. Le traitement automatique peut évaluer le dossier ; aucune suppression n’est exécutée ici.",near:"L’échéance est proche ; prévoir le suivi.",scheduled:"L’échéance n’est pas atteinte ; poursuivre le suivi."},
  trace:"Traçabilité de la décision",ruleNames:["Calcul de l’échéance","Publication active ?","Gel actif ?","Échéance atteinte ou proche ?","Résultat de la décision"],
  outcomes:{"30":"30 jours","90":"90 jours",yes:"Oui",no:"Non",reached:"Atteinte",near:"Dans les 30 jours",future:"Future",protected:"Protégé",eligible:"Éligible",scheduled:"Programmé"},
  error:"Dates ou conditions invalides. Les événements ne peuvent pas être postérieurs à l’évaluation ; vérifiez les dates de référence.",
  note:"Démonstration pédagogique locale : dates calendaires, pas d’accès au système réel, aucune mutation ni suppression. Les scénarios de gel et réexamen illustrent les règles documentées, pas une preuve d’exécution en production."
 },
 en:{
  scenario:"Choose a fictional scenario",scenarios:["Submission under assessment","Rejected recommendation","Publication due for review","Withdrawal with active hold","Hold released after deadline (hypothetical)","Approved but unpublished"],
  examples:["A recommendation received December 5 remains retained until March 5 unless an applicable event changes the rule.","A recommendation rejected January 1 receives a new deadline of January 31.","Annual review is overdue: active publication remains protected.","The withdrawn record has an active hold. Even when hold review is overdue, protection remains.","If the hold were released February 15, an unpublished record due January 31 would become eligible.","An approved but unpublished recommendation is not protected by approval alone."],
  steps:["Collection","Assessment","Business decision","Retention","Final status"],
  descriptions:["A record is created for a defined purpose.","The record is reviewed; approval alone does not protect it.","The business status determines the applicable deadline rule.","Dates and exceptions are assessed separately.","Eligibility is not proof of deletion."],
  prev:"Previous",next:"Next",restart:"Restart",stage:"Step",
  status:"Business status",statusNames:["Pending","Under review","Approved, unpublished","Published","Rejected","Withdrawn"],
  reference:"Creation or rejection/withdrawal date",evaluation:"Evaluation date",pub:"Associated active publication",pubDate:"Publication or latest confirmed review date",hold:"Active hold",holdDate:"Hold or latest review date",holdReview:"Hold review date (optional)",due:"Retention deadline",review:"Publication review",holdReviewLabel:"Hold review",reviewDue:"Review reached or overdue; protection remains",reviewNear:"Review due within 30 days; protection remains",
  states:{protected:"Protected",eligible:"Eligible under the model",near:"Deadline approaching",scheduled:"Scheduled retention"},
  stateHelp:{protected:"An active publication or hold blocks purge.",eligible:"Deadline reached and no active protection. Automated processing may assess the record; no deletion is performed here.",near:"Deadline approaching; plan follow-up.",scheduled:"Deadline not reached; continue monitoring."},
  trace:"Decision trace",ruleNames:["Deadline calculation","Active publication?","Active hold?","Deadline reached or near?","Decision outcome"],
  outcomes:{"30":"30 days","90":"90 days",yes:"Yes",no:"No",reached:"Reached",near:"Within 30 days",future:"Future",protected:"Protected",eligible:"Eligible",scheduled:"Scheduled"},
  error:"Invalid dates or conditions. Events cannot be later than evaluation; check reference dates.",
  note:"Local educational demonstration: calendar dates, no access to real systems, no mutation or deletion. Hold and review scenarios illustrate documented rules, not production execution evidence."
 }
} as const;
function dateLabel(value:string|null,locale:Locale){return value?new Intl.DateTimeFormat(locale==="fr"?"fr-CA":"en-CA",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(value+"T00:00:00Z")):"—"}
const tr=(l:Locale,fr:string,en:string)=>l==="fr"?fr:en;
const groups:Scenario["group"][]=["normal","publication","hold","alerts"];
function ScenarioSelect({locale,value,onChange,custom=false}:{locale:Locale;value:string;onChange:(v:string)=>void;custom?:boolean}){
 const t=(fr:string,en:string)=>tr(locale,fr,en);
 const names=[t("Traitement et échéances","Assessment and deadlines"),t("Publication et réexamen","Publication and review"),t("Gel de conservation","Retention hold"),t("Notifications simulées","Simulated notifications")];
 return <label>{copy[locale].scenario}<select value={value} onChange={e=>onChange(e.target.value)}>{custom&&<option value="custom">{t("Personnalisé","Custom")}</option>}{groups.map((g,i)=><optgroup label={names[i]} key={g}>{scenarios.filter(s=>s.group===g).map(s=><option key={s.id} value={s.id}>{s.id} · {s.title[locale]}</option>)}</optgroup>)}</select></label>;
}
function Dates({locale,r}:{locale:Locale;r:CaseResult}){
 const t=(fr:string,en:string)=>tr(locale,fr,en);
 return <dl className="dg-dates"><dt>{t("Échéance initiale (90 jours)","Initial deadline (90 days)")}</dt><dd className="dg-key-value">{dateLabel(r.initialDue,locale)}</dd><dt>{t("Échéance applicable","Applicable deadline")}</dt><dd className="dg-key-value">{dateLabel(r.due,locale)}</dd><dt>{copy[locale].review}</dt><dd>{dateLabel(r.publicationReview,locale)}</dd><dt>{copy[locale].holdReviewLabel}</dt><dd>{dateLabel(r.holdReview,locale)}</dd></dl>;
}
function Outcome({locale,r}:{locale:Locale;r:CaseResult}){
 const c=copy[locale],t=(fr:string,en:string)=>tr(locale,fr,en);
 if(r.state==="protected"){
  const reason=r.published&&r.held
   ?t("La publication active et le gel de conservation bloquent la purge.","Both the active publication and the retention hold block purge.")
   :r.published?t("La publication active bloque la purge.","The active publication blocks purge.")
   :t("Le gel de conservation bloque la purge.","The retention hold blocks purge.");
  return <div className="dg-protected-result">
   <h4><ShieldCheck aria-hidden="true" size={22} strokeWidth={1.8}/>{c.states.protected}</h4>
   <p>{reason}</p>
   {(r.publicationReviewDue||r.holdReviewDue)&&<p className="dg-warning">{c.reviewDue}</p>}
   {(r.publicationReviewNear||r.holdReviewNear)&&<p>{c.reviewNear}</p>}
  </div>;
 }
 return <><h4 className={r.state==="scheduled"?"dg-scheduled-status":undefined}>{c.states[r.state]}</h4><p>{c.stateHelp[r.state]}</p>{(r.publicationReviewDue||r.holdReviewDue)&&<p className="dg-warning">{c.reviewDue}</p>}{(r.publicationReviewNear||r.holdReviewNear)&&<p>{c.reviewNear}</p>}</>;
}
function Choices({items,value,onChange,label}:{items:{id:string;label:string}[];value:string;onChange:(id:string)=>void;label:string}){
 return <div className="dg-choices" role="group" aria-label={label}>{items.map(item=><button type="button" aria-pressed={value===item.id} key={item.id} onClick={()=>onChange(item.id)}>{item.label}</button>)}</div>;
}
function Alerts({locale,r,context}:{locale:Locale;r:CaseResult;context:"simulator"|"lifecycle"|"outcome"|"review"}){
 const t=(fr:string,en:string)=>tr(locale,fr,en);
 const labels={retention:t("Échéance de conservation","Retention deadline"),publication:t("Réexamen de publication","Publication review"),hold:t("Réexamen du gel","Hold review")};
 const levels={none:t("Aucun rappel","No reminder"),preventive:t("Préventif","Preventive"),priority:t("Prioritaire","Priority"),urgent:t("Urgent","Urgent"),reached:t("Échéance atteinte","Deadline reached"),overdue:t("En retard","Overdue")};
 const instructions={
  simulator:t("Modifiez la date d’évaluation (bloc « 4. Évaluation ») pour observer le niveau de rappel en temps réel. Essayez aussi les scénarios S11 et S12.","Change the evaluation date (section “4. Evaluation”) to see the reminder level update instantly. You can also try scenarios S11 and S12."),
  lifecycle:t("Choisissez un scénario, puis ouvrez l’étape 5 pour observer ses rappels. Essayez S11 ou S12, ou modifiez les conditions dans l’Outcome Explorer ci-dessous.","Choose a scenario, then open step 5 to see its reminders. Try S11 or S12, or change the conditions in the Outcome Explorer below."),
  outcome:t("Sélectionnez une position de l’échéance ou modifiez les protections ci-dessus pour observer les rappels recalculés.","Select a deadline position or change the protections above to see recalculated reminders."),
  review:t("Choisissez Publication ou Gel, puis changez la date d’évaluation relative au réexamen. Essayez 7 jours avant, le jour du réexamen et 1 jour après.","Choose Publication or Hold, then change the evaluation date relative to review. Try 7 days before, the review day and 1 day after.")
 };
 return <div className="dg-subpanel">
  <h4>{t("Notifications — simulation interactive","Notifications — interactive simulation")}</h4>
  <p><strong>{t("Pour tester :","To test:")}</strong> {instructions[context]}</p>
  <p><b>{t("Destinataire prévu : l’administrateur.","Intended recipient: the administrator.")}</b> {t("Des notifications sont prévues dans le processus cible à l’approche, à l’atteinte ou en cas de dépassement de l’échéance de conservation, du réexamen annuel de publication ou du réexamen du gel.","The intended process includes notifications as the retention deadline, annual publication review or hold review approaches, is reached or becomes overdue.")}</p>
  <p>{t("Seuils illustratifs : 30 jours (préventif), 7 jours (prioritaire), 1 jour (urgent), jour J (échéance atteinte), puis retard.","Illustrative thresholds: 30 days (preventive), 7 days (priority), 1 day (urgent), due day (deadline reached), then overdue.")}</p>
  <div aria-live="polite">{r.alerts.length?r.alerts.map(a=><div key={a.type} className="dg-alert-row"><b>{labels[a.type]}</b><div className="dg-alert-values dg-value-feedback" key={a.due+"-"+a.days+"-"+a.level}><span className="dg-alert-date"><b>{dateLabel(a.due,locale)}</b><span> · {a.days} {t(Math.abs(a.days)<=1?"jour":"jours",Math.abs(a.days)===1?"day":"days")}</span></span><strong className="dg-alert-level">{levels[a.level]}</strong></div></div>):<p>{t("Aucune échéance de suivi applicable.","No applicable monitoring deadline.")}</p>}</div>
  <small>{t("Aucun envoi réel ; cette simulation ne constitue pas une validation en production.","No actual notifications are sent; this simulation does not constitute production validation.")}</small>
 </div>;
}
function DecisionExplorer({locale}:{locale:Locale}){
 const t=(fr:string,en:string)=>tr(locale,fr,en);const c=copy[locale];
 const [status,setStatus]=useState<CaseInput["status"]>("pending");
 const choices=statuses.filter(s=>s!=="review").map(s=>({id:s,label:s==="pending"?t("En traitement","Under assessment"):c.statusNames[statuses.indexOf(s)]}));
 const r=evaluateCase({...base,status,decisionDate:"2026-12-10",evaluation:"2026-12-10"});
 return <div className="dg-subpanel"><h4>Business Decision Explorer</h4><p>{t("Comparez cinq décisions indépendantes pour un dossier fictif reçu le 5 décembre, évalué le 10 décembre 2026. Une publication est une décision distincte de l’approbation.","Compare five independent decisions for a fictional record received December 5 and assessed December 10, 2026. Publication is distinct from approval.")}</p><Choices items={choices} value={status} onChange={v=>setStatus(v as CaseInput["status"])} label={c.status}/><Dates locale={locale} r={r}/><Outcome locale={locale} r={r}/></div>;
}
function ProtectionExplorer({locale}:{locale:Locale}){
 const t=(fr:string,en:string)=>tr(locale,fr,en);
 const items=[{id:"S01",label:t("Sans protection","No protection")},{id:"S08",label:t("Publication active","Active publication")},{id:"S04",label:t("Gel actif","Active hold")},{id:"S10",label:t("Gel à réexaminer","Hold overdue for review")},{id:"S05",label:t("Gel levé (hypothèse)","Released hold (hypothesis)")}];
 const [id,setId]=useState("S01");const s=scenarios.find(s=>s.id===id)!;const r=evaluateCase(s.input);
 return <div className="dg-subpanel"><h4>Retention &amp; Protection Explorer</h4><p>{t("Comparez l’effet des protections sur la conservation, sans modifier le scénario principal.","Compare protection effects on retention without changing the main scenario.")}</p><Choices items={items} value={id} onChange={setId} label={t("Protection","Protection")}/><p>{s.description[locale]}</p><Dates locale={locale} r={r}/><Outcome locale={locale} r={r}/></div>;
}
function OutcomeExplorer({locale}:{locale:Locale}){
 const t=(fr:string,en:string)=>tr(locale,fr,en);const c=copy[locale];
 const [offset,setOffset]=useState("0");const [pub,setPub]=useState(false);const [hold,setHold]=useState(false);
 const r=evaluateCase({...base,evaluation:shift("2027-03-05",-Number(offset)),activePublication:pub,hold});
 return <div className="dg-subpanel"><h4>Outcome Explorer</h4><p>{t("Modifiez les conditions d’un dossier fictif dont l’échéance est le 5 mars 2027. Le résultat ne déclenche aucune action réelle.","Change conditions for a fictional record due March 5, 2027. Results trigger no real action.")}</p><Choices label={t("Position de l’échéance","Deadline position")} value={offset} onChange={setOffset} items={[{id:"60",label:t("Dans 60 jours","In 60 days")},{id:"15",label:t("Dans 15 jours","In 15 days")},{id:"0",label:t("Atteinte","Reached")},{id:"-15",label:t("Dépassée de 15 jours","15 days overdue")}]}/><label className="dg-check"><input type="checkbox" checked={pub} onChange={e=>setPub(e.target.checked)}/>{c.pub}</label><label className="dg-check"><input type="checkbox" checked={hold} onChange={e=>setHold(e.target.checked)}/>{c.hold}</label><Outcome locale={locale} r={r}/><Alerts locale={locale} r={r} context="outcome"/></div>;
}
export function LifecycleExplorer({locale}:{locale:Locale}){
 const c=copy[locale],t=(fr:string,en:string)=>tr(locale,fr,en);
 const [id,setId]=useState("S01");const [step,setStep]=useState(0);
 const s=scenarios.find(s=>s.id===id)!;const r=evaluateCase(s.input);
 return <div className="dg-interactive dg-v2">
  <ScenarioSelect locale={locale} value={id} onChange={v=>{setId(v);setStep(0)}}/><p>{s.description[locale]}</p>
  <ol className="dg-flow" aria-label={t("Parcours du dossier","Record journey")}>{c.steps.map((name,i)=><li key={name} className={i===step?"dg-current":i<step?"dg-past":""} aria-current={i===step?"step":undefined}><button type="button" onClick={()=>setStep(i)}><span>{i+1}</span>{name}</button></li>)}</ol>
  <div key={id+"-"+step} className="dg-step-panel dg-reveal"><h4>{c.steps[step]}</h4>
   {step===0&&<><p>{t("Collecter uniquement les renseignements nécessaires à l’évaluation d’une recommandation, pour une finalité définie. La création démarre le délai initial de 90 jours.","Collect only information necessary to assess a recommendation, for a defined purpose. Creation starts the initial 90-day period.")}</p><p>{t("Création","Creation")}: <b>{dateLabel(s.input.creation,locale)}</b> → {t("échéance initiale","initial deadline")}: <b>{dateLabel(r.initialDue,locale)}</b></p></>}
   {step===1&&<><p>{t("L’administrateur examine les renseignements requis, les consentements et les critères de publication. Ce sont des contrôles à effectuer, pas une preuve que tous ont été satisfaits. L’instruction ne prolonge pas automatiquement la conservation.","The administrator assesses required information, consent and publication criteria. These are checks to perform, not evidence that all passed. Assessment does not automatically extend retention.")}</p><p>{t("Situation du scénario à la date d’évaluation","Scenario at evaluation")}: <b>{c.statusNames[statuses.indexOf(s.input.status)]}</b>. {t("Une approbation seule ne protège pas et ne publie pas automatiquement.","Approval alone does not protect or automatically publish.")}</p><Dates locale={locale} r={r}/></>}
   {step===2&&<><p>{c.descriptions[2]} <b>{c.statusNames[statuses.indexOf(s.input.status)]}</b></p><Dates locale={locale} r={r}/><DecisionExplorer locale={locale}/></>}
   {step===3&&<><p>{t("La publication active et le gel bloquent la purge, indépendamment de l’échéance. Le réexamen ne met pas automatiquement fin à une protection.","Active publication and hold block purge independently of the deadline. Review does not automatically end protection.")}</p><Dates locale={locale} r={r}/><ProtectionExplorer locale={locale}/></>}
   {step===4&&<><Outcome locale={locale} r={r}/><Dates locale={locale} r={r}/><Alerts locale={locale} r={r} context="lifecycle"/><OutcomeExplorer locale={locale}/></>}
  </div>
  <div className="dg-controls"><button type="button" onClick={()=>setStep(s=>s-1)} disabled={step===0}>{c.prev}</button><span aria-live="polite">{c.stage} {step+1}/5</span><button type="button" onClick={()=>setStep(s=>s===4?0:s+1)}>{step===4?c.restart:c.next}</button></div><small>{c.note}</small>
 </div>;
}
function Trace({locale,r,count,onReplay,onNext}:{locale:Locale;r:CaseResult;count:number;onReplay:()=>void;onNext:()=>void}){
 const c=copy[locale],t=(fr:string,en:string)=>tr(locale,fr,en);
 return <div className="dg-subpanel"><h4>{c.trace}</h4><p>{t("Rejouez les contrôles qui conduisent au résultat calculé. Cette trace pédagogique n’est pas un journal d’audit réel.","Replay the checks leading to the computed outcome. This educational trace is not an actual audit log.")}</p><ol className="dg-trace">{r.trace.map((x,i)=><li key={x.rule} className={i===count-1?"dg-trace-active":""}><b>{c.ruleNames[i]}</b><span>{i<count?((x.rule==="BR-ELIGIBILITY"&&x.outcome==="near"?c.states.near:c.outcomes[x.outcome as keyof typeof c.outcomes])??x.outcome):"—"}</span></li>)}</ol><div className="dg-controls"><button type="button" onClick={onReplay}>{t("Rejouer les contrôles","Replay checks")}</button><span aria-live="polite">{count}/{r.trace.length}</span><button type="button" disabled={count===r.trace.length} onClick={onNext}>{c.next}</button></div></div>;
}
function ProtectionMatrix({locale}:{locale:Locale}){
 const t=(fr:string,en:string)=>tr(locale,fr,en);const c=copy[locale];const [selected,setSelected]=useState("0");
 const cases=Array.from({length:8},(_,n)=>({id:String(n),activePublication:!!(n&1),hold:!!(n&2),reached:!!(n&4)}));
 const rows=cases.map(x=>({...x,result:evaluateCase({...base,status:"withdrawn",evaluation:x.reached?"2027-02-15":"2027-01-15",activePublication:x.activePublication,hold:x.hold})}));
 const selectedRow=rows[Number(selected)];
 const r=selectedRow.result;
 const reason=r.state==="protected"
  ?r.published&&r.held
   ?t("La publication active et le gel de conservation bloquent la purge. Tant que l’une des deux protections reste active, le dossier n’est pas éligible.","Both the active publication and the retention hold block purge. The record is not eligible while either protection remains active.")
   :r.published?t("La publication active bloque la purge.","The active publication blocks purge.")
   :t("Le gel de conservation bloque la purge.","The retention hold blocks purge.")
  :c.stateHelp[r.state];
 const deadlineGroups=[
  {reached:false,label:t("Échéance future","Future deadline"),evaluation:"2027-01-15"},
  {reached:true,label:t("Échéance échue","Overdue deadline"),evaluation:"2027-02-15"}
 ];
 return <div className="dg-subpanel dg-protection-matrix">
  <h4>Protection Rules Explorer</h4>
  <p>{t("Huit combinaisons sur un retrait fictif le 1er janvier : la règle des 30 jours s’applique, mais les deux protections peuvent se cumuler.","Eight combinations for a fictional January 1 withdrawal: the 30-day rule applies, but both protections may coexist.")}</p>
  {deadlineGroups.map(group=><div className="dg-matrix-group" key={group.evaluation}>
   <h5>{group.label} <span>· {t("Évaluation","Evaluation")}: {dateLabel(group.evaluation,locale)}</span></h5>
   <Choices label={group.label} value={selected} onChange={setSelected} items={rows.filter(x=>x.reached===group.reached).map(x=>({id:x.id,label:`${x.activePublication?t("Publication active","Active publication"):t("Sans publication","No publication")} · ${x.hold?t("Gel actif","Active hold"):t("Sans gel","No hold")}`}))}/>
  </div>)}
  <p aria-live="polite"><b>{c.states[r.state]}</b> — {reason}</p>
  <Dates locale={locale} r={r}/>
 </div>;
}
function ReviewSchedule({locale}:{locale:Locale}){
 const t=(fr:string,en:string)=>tr(locale,fr,en);const [kind,setKind]=useState("publication");const [confirmed,setConfirmed]=useState(false);const [offset,setOffset]=useState("30");
 const i:CaseInput={...base,status:kind==="publication"?"published":"pending",hold:kind==="hold",evaluation:"2027-12-10",lastPublicationReview:confirmed?"2027-12-10":"",lastHoldReview:confirmed?"2027-12-10":""};
 const target=evaluateCase(i);const due=kind==="publication"?target.publicationReview!:target.holdReview!;
 // Confirmation can only be an event in the past relative to evaluation.
 const evaluation=shift(due,-Number(offset));const min=confirmed?"2027-12-10":kind==="publication"?base.publicationDate:base.holdDate;
 const r=evaluateCase({...i,evaluation:evaluation<min?min:evaluation});
 return <div className="dg-subpanel"><h4>Review Schedule Explorer</h4><Choices label={t("Type de réexamen","Review type")} value={kind} onChange={setKind} items={[{id:"publication",label:t("Publication","Publication")},{id:"hold",label:t("Gel","Hold")}]}/><label className="dg-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{t("Réexamen confirmé le 10 décembre 2027 (hypothèse)","Review confirmed December 10, 2027 (hypothesis)")}</label><label>{t("Date d’évaluation relative au réexamen","Evaluation relative to review")}<select value={offset} onChange={e=>setOffset(e.target.value)}>{[60,30,7,1,0,-1].map(n=><option key={n} value={n}>{n>1?t(`${n} jours avant`,`${n} days before`):n===1?t("1 jour avant","1 day before"):n===0?t("Jour du réexamen","Review day"):t("1 jour après","1 day after")}</option>)}</select></label><p>{t("Évaluation","Evaluation")}: {dateLabel(evaluation<min?min:evaluation,locale)}. {t("Un réexamen confirmé renouvelle le calendrier ; il ne lève pas automatiquement un gel ni ne retire une publication.","A confirmed review renews the schedule; it does not automatically release a hold or withdraw a publication.")}</p><Dates locale={locale} r={r}/><Outcome locale={locale} r={r}/><Alerts locale={locale} r={r} context="review"/></div>;
}
function EvaluationExplanation({locale,evaluation,status,r}:{locale:Locale;evaluation:string;status:CaseInput["status"];r:CaseResult|null}){
 const t=(fr:string,en:string)=>tr(locale,fr,en);
 const title=t("Comprendre le résultat","Understand the result");
 if(!r)return <div className="dg-evaluation-explanation" aria-live="polite"><h4>{title}</h4><p>{t("Corrigez les dates ou les conditions pour afficher l’explication du résultat.","Correct the dates or conditions to see the result explained.")}</p></div>;
 const businessExplanation={
  pending:t("La recommandation attend une décision administrative. Même conforme, elle ne sera ni approuvée ni publiée automatiquement. Le délai initial de 90 jours continue de s’appliquer.","The recommendation awaits an administrative decision. Even if compliant, it is neither approved nor published automatically. The initial 90-day period still applies."),
  review:t("L’évaluation permet de vérifier la conformité. Elle ne constitue pas une approbation, ne déclenche pas de publication automatique et ne prolonge pas le délai de 90 jours.","Assessment checks compliance. It is not approval, does not trigger automatic publication and does not extend the 90-day period."),
  approved:t("L’approbation seule ne déclenche pas la publication et ne prolonge pas le délai de 90 jours. Une décision administrative distincte de publication est nécessaire.","Approval alone does not trigger publication or extend the 90-day period. A separate administrative publication decision is required."),
  published:t("Le dossier est au statut publié, distinct de l’approbation. La publication active constitue une protection contre la purge.","The record is published, a status distinct from approval. Active publication protects against purge."),
  rejected:t("Le rejet déclenche le délai de 30 jours à compter de la date de rejet, sans lever une protection active.","Rejection starts the 30-day period from the rejection date without ending an active protection."),
  withdrawn:t("Le retrait déclenche le délai de 30 jours à compter de la date de retrait, sans lever une protection active.","Withdrawal starts the 30-day period from the withdrawal date without ending an active protection.")
 }[status];
 const count=Math.abs(r.days);
 const period=t(`${count} ${count===1?"jour":"jours"}`,`${count} ${count===1?"day":"days"}`);
 const timing=r.days>0?t(`L’échéance est dans ${period}.`,`The deadline is in ${period}.`):r.days===0?t("L’échéance est atteinte aujourd’hui (date simulée).","The deadline is reached today (simulated date)."):t(`L’échéance est dépassée de ${period}.`,`The deadline is ${period} overdue.`);
 const consequence=r.published&&r.held
  ?t("La publication active et le gel de conservation bloquent la purge. Tant que l’une des deux reste active, le dossier n’est pas éligible.","The active publication and retention hold block purge. The record is not eligible while either protection remains active.")
  :r.published?t("La publication active protège le dossier, même après l’échéance de conservation.","The active publication protects the record, even after the retention deadline.")
  :r.held?t("Le gel de conservation protège le dossier, même après l’échéance de conservation.","The retention hold protects the record, even after the retention deadline.")
  :r.state==="eligible"?t("Aucune protection n’est active : le dossier est éligible à la purge selon le modèle. Le traitement automatique peut évaluer le dossier, mais aucune suppression n’est exécutée dans cette simulation.","Neither protection is active: the record is eligible for purge under the model. Automated processing may assess the record, but no deletion is performed in this simulation.")
  :r.state==="near"?t("Aucune protection n’est active. Le dossier reste conservé et un suivi est à prévoir avant l’échéance.","Neither protection is active. The record remains retained, and follow-up is needed before the deadline.")
  :t("Aucune protection n’est active, mais le délai de conservation n’est pas terminé. Le dossier reste conservé.","Neither protection is active, but the retention period has not ended. The record remains retained.");
 return <div className="dg-evaluation-explanation" aria-live="polite" aria-atomic="true">
  <h4>{title}</h4>
  <p>{t("À la date d’évaluation du","At the evaluation date of")} <b className="dg-key-value">{dateLabel(evaluation,locale)}</b>, {t("l’échéance applicable est le","the applicable deadline is")} <b className="dg-key-value">{dateLabel(r.due,locale)}</b>.</p>
  <p><b className="dg-key-value">{timing}</b></p>
  <p><b>{t("Décision métier :","Business decision:")} {copy[locale].statusNames[statuses.indexOf(status)]}.</b> {businessExplanation}</p>
  <p>{consequence}</p>
  {(r.published||r.held)&&<div className="dg-explanation-reviews">
   {r.published&&<p>{t("Réexamen de publication :","Publication review:")} <b>{dateLabel(r.publicationReview,locale)}</b>{r.publicationReviewDue&&<strong className="dg-warning"> · {t("À réexaminer","Review due")}</strong>}.</p>}
   {r.held&&<p>{t("Réexamen du gel :","Hold review:")} <b>{dateLabel(r.holdReview,locale)}</b>{r.holdReviewDue&&<strong className="dg-warning"> · {t("À réexaminer","Review due")}</strong>}.</p>}
   <p>{t("Un réexamen ne met pas automatiquement fin à une protection.","A review does not automatically end a protection.")}</p>
  </div>}
  <div className="dg-explanation-reviews">
   <p><b>{t("Qu’est-ce que la purge ?","What is purge?")}</b></p>
   <p>{t("La purge désigne la suppression définitive des données concernées par la règle de conservation. Elle intervient dans le processus prévu lorsque l’échéance est atteinte, qu’aucune protection n’est active et que les contrôles applicables sont satisfaits.","Purge means permanently deleting the data covered by the retention rule. It takes place in the designated process once the deadline is reached, no protection is active and applicable checks are satisfied.")}</p>
   <p><b>{t("Éligible ne signifie pas supprimé.","Eligible does not mean deleted.")}</b> {t("Cette démonstration calcule uniquement l’éligibilité ; aucune donnée réelle n’est supprimée.","This demonstration only calculates eligibility; no real data is deleted.")}</p>
  </div>
 </div>;
}
export function RetentionSimulator({locale}:{locale:Locale}){
 const c=copy[locale],t=(fr:string,en:string)=>tr(locale,fr,en);
 const [id,setId]=useState("S01");const [input,setInput]=useState<CaseInput>({...scenarios[0].input});
 const [lastScenarioId,setLastScenarioId]=useState("S01");
 const [traceCount,setTraceCount]=useState(5);
 const [resetMessage,setResetMessage]=useState("");
 const scenarioRef=useRef<HTMLDivElement>(null);
 const [resetRevision,setResetRevision]=useState(0);
 // Wait for the restored inputs and collapsed conditional fields to commit
 // before scrolling; every replay, even of an unchanged scenario, can trigger it.
 useEffect(()=>{
  if(!resetRevision||!resetMessage)return;
  const frame=window.requestAnimationFrame(()=>{
   const target=scenarioRef.current;
   if(!target)return;
   target.querySelector<HTMLElement>(".dg-reset-feedback")?.focus({preventScroll:true});
   target.scrollIntoView({block:"start",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
  });
  return ()=>window.cancelAnimationFrame(frame);
 },[resetRevision,resetMessage]);
 const update=<K extends keyof CaseInput>(key:K,value:CaseInput[K])=>{setInput(p=>({...p,[key]:value}));setId("custom");setTraceCount(5);setResetMessage("")};
 const chooseScenario=(v:string)=>{const s=scenarios.find(s=>s.id===v);if(s){setId(v);setLastScenarioId(v);setInput({...s.input});setTraceCount(5);setResetMessage("")}};
 const replayScenario=()=>{
  const s=scenarios.find(s=>s.id===lastScenarioId)??scenarios[0];
  setId(s.id);setLastScenarioId(s.id);setInput({...s.input});setTraceCount(1);
  setResetMessage(t(`Scénario ${s.id} réinitialisé avec succès.`,`Scenario ${s.id} reset successfully.`));
  setResetRevision(n=>n+1);
 };
 let r:CaseResult|null=null;try{r=evaluateCase(input)}catch{/* displayed inline */}
 const traceLength=r?.trace.length??5;
 const dateField=(key:"creation"|"decisionDate"|"evaluation"|"publicationDate"|"lastPublicationReview"|"holdDate"|"lastHoldReview"|"holdReviewDate",label:string)=><label>{label}<input type="date" value={input[key]} onChange={e=>update(key,e.target.value)}/></label>;
 const pub=input.status==="published"||input.activePublication;
 return <div className="dg-interactive dg-v2"><div className="dg-scenario-reset-target" ref={scenarioRef}><ScenarioSelect locale={locale} value={id} custom={id==="custom"} onChange={chooseScenario}/><div className="dg-reset-feedback" role="status" aria-live="polite" tabIndex={-1}>{resetMessage}</div></div>{id!=="custom"&&<p>{scenarios.find(s=>s.id===id)?.description[locale]}</p>}
 <div className="dg-simulator"><div className="dg-fields">
 <fieldset><legend>{t("1. Dossier et événement","1. Record and event")}</legend><label>{c.status}<select value={input.status} onChange={e=>update("status",e.target.value as CaseInput["status"])}>{statuses.map((s,i)=><option value={s} key={s}>{c.statusNames[i]}</option>)}</select></label>{dateField("creation",t("Date de création","Creation date"))}{["rejected","withdrawn"].includes(input.status)&&dateField("decisionDate",t("Date de rejet ou retrait","Rejection or withdrawal date"))}</fieldset>
 <fieldset><legend>{t("2. Publication","2. Publication")}</legend><label className="dg-check"><input type="checkbox" checked={pub} disabled={input.status==="published"} onChange={e=>update("activePublication",e.target.checked)}/>{c.pub}</label>{pub&&<>{dateField("publicationDate",t("Date de publication","Publication date"))}{dateField("lastPublicationReview",t("Dernier réexamen confirmé (facultatif)","Last confirmed review (optional)"))}</>}</fieldset>
 <fieldset><legend>{t("3. Gel de conservation","3. Retention hold")}</legend><label className="dg-check"><input type="checkbox" checked={input.hold} onChange={e=>update("hold",e.target.checked)}/>{c.hold}</label>{input.hold&&<>{dateField("holdDate",t("Date d’activation du gel","Hold activation date"))}{dateField("lastHoldReview",t("Dernier réexamen confirmé (facultatif)","Last confirmed review (optional)"))}{dateField("holdReviewDate",c.holdReview)}</>}</fieldset>
 <fieldset><legend>{t("4. Évaluation","4. Evaluation")}</legend>{dateField("evaluation",c.evaluation)}</fieldset><button className="dg-replay-scenario" type="button" onClick={replayScenario}>{t("Rejouer le scénario","Replay scenario")}</button>{resetMessage&&<div className="dg-reset-feedback" aria-hidden="true">{resetMessage}</div>}<EvaluationExplanation locale={locale} evaluation={input.evaluation} status={input.status} r={r}/></div>
 <div className="dg-result">{r?<><div className="dg-reveal" key={r.state+r.due} aria-live="polite"><Outcome locale={locale} r={r}/><Dates locale={locale} r={r}/><div className="dg-subpanel"><h4>{t("Moteur de calcul","Calculation engine")}</h4><p>{dateLabel(r.reference,locale)} + {r.duration} {t("jours","days")} = <b className="dg-key-value">{dateLabel(r.due,locale)}</b></p><p>{t("Jours avant l’échéance applicable","Days until applicable deadline")}: <b key={r.days} className="dg-key-value dg-days-value dg-value-feedback">{r.days} {t(Math.abs(r.days)<=1?"jour":"jours",Math.abs(r.days)===1?"day":"days")}</b></p></div></div><Trace locale={locale} r={r} count={traceCount} onReplay={()=>setTraceCount(1)} onNext={()=>setTraceCount(n=>Math.min(n+1,traceLength))}/><Alerts locale={locale} r={r} context="simulator"/></>:<div className="dg-input-error" role="alert"><h4><CircleAlert aria-hidden="true" size={22} strokeWidth={1.8}/>{t("Anomalie de saisie — calcul suspendu","Input error — calculation suspended")}</h4><p>{c.error} {t("La création doit précéder les événements, et chaque réexamen confirmé doit suivre son activation.","Creation must precede events, and each confirmed review must follow its activation.")}</p></div>}</div></div>
 <ProtectionMatrix locale={locale}/><ReviewSchedule locale={locale}/><small>{c.note}</small></div>;
}
