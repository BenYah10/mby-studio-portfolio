// Public fictional calendar model. No I/O, authentication, production data or mutations.
import {evaluateRetention, statuses} from "./retention-model.mjs";
const DAY=86400000;
function time(s){
 if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new RangeError("invalid date");
 const d=new Date(s+"T00:00:00Z");
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==s) throw new RangeError("invalid date");
 return +d;
}
export const shift=(s,n)=>new Date(time(s)+n*DAY).toISOString().slice(0,10);
const daysBetween=(a,b)=>(time(b)-time(a))/DAY;
export function evaluateCase(i){
 const created=time(i.creation), evaluated=time(i.evaluation);
 if(evaluated<created||!statuses.includes(i.status)) throw new RangeError("invalid timeline");
 function event(s,min=created){const t=time(s);if(t<min||t>evaluated)throw new RangeError("invalid event");return t;}
 const short=["rejected","withdrawn"].includes(i.status);
 if(short)event(i.decisionDate);
 const published=i.status==="published"||i.activePublication;
 if(published){const start=event(i.publicationDate);if(i.lastPublicationReview)event(i.lastPublicationReview,start);}
 if(i.hold){const start=event(i.holdDate);if(i.lastHoldReview)event(i.lastHoldReview,start);}
 const r=evaluateRetention({status:i.status,reference:short?i.decisionDate:i.creation,evaluation:i.evaluation,activePublication:i.activePublication,hold:i.hold,publicationReviewAnchor:i.lastPublicationReview||i.publicationDate,holdReviewAnchor:i.lastHoldReview||i.holdDate,holdReviewDate:i.holdReviewDate});
 const alerts=[];
 function alert(type,due){if(!due)return;const days=daysBetween(i.evaluation,due);alerts.push({type,due,days,level:days>30?"none":days>7?"preventive":days>1?"priority":days>0?"urgent":days===0?"reached":"overdue"});}
 if(!r.published&&!r.held)alert("retention",r.due);
 alert("publication",r.publicationReview);
 alert("hold",r.holdReview);
 return {...r,initialDue:shift(i.creation,90),reference:short?i.decisionDate:i.creation,duration:short?30:90,alerts};
}
export const base={status:"pending",creation:"2026-12-05",evaluation:"2026-12-15",decisionDate:"2027-01-01",activePublication:false,publicationDate:"2026-12-10",lastPublicationReview:"",hold:false,holdDate:"2026-12-11",lastHoldReview:"",holdReviewDate:""};
const s=(id,group,fr,en,descFr,descEn,overrides)=>({id,group,title:{fr,en},description:{fr:descFr,en:descEn},input:{...base,...overrides}});
export const scenarios=[
 s("S01","normal","Soumission en traitement","Submission under assessment","Reçue le 5 décembre : conservation initiale de 90 jours.","Received December 5: initial 90-day retention.",{}),
 s("S02","normal","Recommandation rejetée","Rejected recommendation","Rejet le 1er janvier : échéance recalculée au 31 janvier.","Rejected January 1: deadline recalculated to January 31.",{status:"rejected",evaluation:"2027-01-15"}),
 s("S03","publication","Publication active","Active publication","Publication active : protection indépendante de l’échéance.","Active publication: protection independent of the deadline.",{status:"published"}),
 s("S04","hold","Retrait avec gel actif","Withdrawal with active hold","Retrait le 1er janvier et gel actif : l’échéance reste le 31 janvier.","Withdrawal January 1 and active hold: deadline remains January 31.",{status:"withdrawn",hold:true,holdDate:"2027-01-15",evaluation:"2027-02-15"}),
 s("S05","hold","Gel levé après échéance (hypothèse)","Hold released after deadline (hypothesis)","Si le gel est levé le 15 février, le dossier non publié devient éligible.","If released February 15, the unpublished record becomes eligible.",{status:"withdrawn",evaluation:"2027-02-15"}),
 s("S06","normal","Approuvée, non publiée","Approved, unpublished","Une approbation seule ne protège pas le dossier.","Approval alone does not protect the record.",{status:"approved",evaluation:"2027-03-05"}),
 s("S07","normal","Conforme, non approuvée à 90 jours","Compliant, unapproved at 90 days","Même supposée conforme, une recommandation non approuvée ne se publie pas automatiquement.","Even if assumed compliant, an unapproved recommendation is not automatically published.",{evaluation:"2027-03-05"}),
 s("S08","publication","Publication active après l’échéance initiale","Active publication after the initial deadline","La publication reste protégée après les 90 jours.","Publication remains protected after 90 days.",{status:"published",evaluation:"2027-03-10"}),
 s("S09","publication","Réexamen annuel dépassé","Annual review overdue","Le réexamen dépassé ne retire pas une publication active.","Overdue review does not withdraw an active publication.",{status:"published",evaluation:"2027-12-11"}),
 s("S10","hold","Réexamen du gel dépassé","Hold review overdue","Un gel ne prend jamais fin automatiquement au réexamen.","A hold never ends automatically at review.",{hold:true,evaluation:"2027-03-12"}),
 s("S11","alerts","Échéance dans 7 jours","Deadline in 7 days","Exemple de notification prioritaire simulée, aucun envoi.","Example of simulated priority notification, no delivery.",{evaluation:"2027-02-26"}),
 s("S12","alerts","Réexamen annuel dans 30 jours","Annual review in 30 days","Exemple de rappel préventif simulé, aucun envoi.","Example of simulated preventive reminder, no delivery.",{status:"published",evaluation:"2027-11-10"})
];
