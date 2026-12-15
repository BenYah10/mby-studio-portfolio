import type { AdminEnvironment } from "./admin-environment-policy";
/** ADM-12-D02-B — Retention management wire contracts; preserve PostgreSQL timestamp precision. */
export const actions = ['hold_activate','hold_review','hold_release','publication_review'] as const;
export const reasons = ['legal_dispute','legal_obligation','security_investigation','consent_dispute','privacy_request','other_justified'] as const;
export const checkKeys = ['professionalRelevance','consentsApplicable','noUnresolvedWithdrawal','publishedDataAppropriate','noOutstandingAnomaly'] as const;
export type Action = typeof actions[number];
export type Reason = typeof reasons[number] | 'publication_maintained';
export type Checks = Record<typeof checkKeys[number],true>;
export type DecisionRequest = {submissionId:string;expectedUpdatedAt:string;action:Action;reasonCode:Reason;justification:string;holdReviewDueAt:string|null;purgeRiskConfirmed:boolean;reviewChecks:Checks|null;confirmed:true};
export function record(v:unknown): v is Record<string,unknown>{return !!v&&typeof v==='object'&&!Array.isArray(v);}
function uuid(v:unknown):v is string{return typeof v==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);}
function stamp(v:unknown):v is string{return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));}
function nullableStamp(v:unknown):v is string|null{return v===null||stamp(v);}
function boolean(v:unknown):v is boolean{return typeof v==='boolean';}
function count(v:unknown):v is number{return typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;}
function isAction(v:unknown):v is Action{return actions.some(a=>a===v);}
function isReason(v:unknown,a:Action):v is Reason{return a==='publication_review'?v==='publication_maintained':reasons.some(r=>r===v);}
function justification(v:unknown):v is string{return typeof v==='string'&&v===v.trim()&&Array.from(v).length>=10&&Array.from(v).length<=1000&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);}
function checks(v:unknown):v is Checks{return record(v)&&Object.keys(v).length===5&&checkKeys.every(k=>v[k]===true);}
function keys(v:Record<string,unknown>,k:readonly string[]){return Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));}
export function parseDetailRequest(v:unknown):{submissionId:string}|null{return record(v)&&keys(v,['submissionId'])&&uuid(v.submissionId)?{submissionId:v.submissionId}:null;}
export function parseDecisionRequest(v:unknown):DecisionRequest|null{
 if(!record(v)||!keys(v,['submissionId','expectedUpdatedAt','action','reasonCode','justification','holdReviewDueAt','purgeRiskConfirmed','reviewChecks','confirmed'])||!uuid(v.submissionId)||!stamp(v.expectedUpdatedAt)||!isAction(v.action)||!isReason(v.reasonCode,v.action)||!justification(v.justification)||!nullableStamp(v.holdReviewDueAt)||!boolean(v.purgeRiskConfirmed)||v.confirmed!==true)return null;
 const a=v.action;
 if((a==='hold_activate'||a==='hold_review')?false:v.holdReviewDueAt!==null)return null;
 // Always require explicit acknowledgement for release, even before expiry.
 if(v.purgeRiskConfirmed!==(a==='hold_release'))return null;
 if(a==='publication_review'?!checks(v.reviewChecks):v.reviewChecks!==null)return null;
 return {submissionId:v.submissionId,expectedUpdatedAt:v.expectedUpdatedAt,action:a,reasonCode:v.reasonCode,justification:v.justification,holdReviewDueAt:v.holdReviewDueAt,purgeRiskConfirmed:v.purgeRiskConfirmed,reviewChecks:v.reviewChecks as Checks|null,confirmed:true};
}
export type Decision={id:string;actor_id:string;action:Action;reason_code:Reason;justification:string;previous_legal_hold:boolean;new_legal_hold:boolean;retention_due_at:string;previous_review_due_at:string|null;new_review_due_at:string|null;hold_review_due_at:string|null;purge_risk_confirmed:boolean;review_checks:Checks|null;created_at:string};
export type Detail={environment:AdminEnvironment;asOf:string;submissionId:string;submissionStatus:string;legalHold:boolean;retentionDueAt:string;reviewDueAt:string|null;updatedAt:string;publicationProtected:boolean;holdReviewDueAt:string|null;decisionCount:number;recentDecisions:Decision[]};
export function parseDetail(v:unknown,id:string,expectedEnvironment:AdminEnvironment):Detail|null{
 if(!record(v)||v.environment!==expectedEnvironment||!stamp(v.asOf)||v.submissionId!==id||!uuid(v.submissionId)||typeof v.submissionStatus!=='string'||!['pending','under_review','approved','published','rejected','withdrawn'].includes(v.submissionStatus)||!boolean(v.legalHold)||!stamp(v.retentionDueAt)||!nullableStamp(v.reviewDueAt)||!stamp(v.updatedAt)||!boolean(v.publicationProtected)||!nullableStamp(v.holdReviewDueAt)||!count(v.decisionCount)||!Array.isArray(v.recentDecisions)||v.recentDecisions.length!==Math.min(50,v.decisionCount))return null;
 const ds:Decision[]=[];
 for(const d of v.recentDecisions as unknown[]){
  if(!record(d)||!uuid(d.id)||!uuid(d.actor_id)||!isAction(d.action)||!isReason(d.reason_code,d.action)||!justification(d.justification)||!boolean(d.previous_legal_hold)||!boolean(d.new_legal_hold)||!stamp(d.retention_due_at)||!nullableStamp(d.previous_review_due_at)||!nullableStamp(d.new_review_due_at)||!nullableStamp(d.hold_review_due_at)||!boolean(d.purge_risk_confirmed)||!stamp(d.created_at)||(d.action==='publication_review'?!checks(d.review_checks):d.review_checks!==null))return null;
  ds.push({id:d.id,actor_id:d.actor_id,action:d.action,reason_code:d.reason_code,justification:d.justification,previous_legal_hold:d.previous_legal_hold,new_legal_hold:d.new_legal_hold,retention_due_at:d.retention_due_at,previous_review_due_at:d.previous_review_due_at,new_review_due_at:d.new_review_due_at,hold_review_due_at:d.hold_review_due_at,purge_risk_confirmed:d.purge_risk_confirmed,review_checks:d.review_checks as Checks|null,created_at:d.created_at});
 }
 if(new Set(ds.map(d=>d.id)).size!==ds.length||(!v.legalHold&&v.holdReviewDueAt!==null))return null;
 return {environment:expectedEnvironment,asOf:v.asOf,submissionId:v.submissionId,submissionStatus:v.submissionStatus,legalHold:v.legalHold,retentionDueAt:v.retentionDueAt,reviewDueAt:v.reviewDueAt,updatedAt:v.updatedAt,publicationProtected:v.publicationProtected,holdReviewDueAt:v.holdReviewDueAt,decisionCount:v.decisionCount,recentDecisions:ds};
}
export const denialCodes=['invalid_request','invalid_reason','unexpected_hold_review_date','unexpected_review_checks','unexpected_purge_confirmation','retention_busy','submission_not_found','stale_submission','hold_already_active','hold_not_active','invalid_hold_review_date','purge_risk_confirmation_required','publication_not_active','review_checks_incomplete'] as const;
export type DecisionResult={ok:false;code:typeof denialCodes[number];auditId:string}|{ok:true;decisionId:string;auditId:string;submissionId:string;action:Action;legalHold:boolean;retentionDueAt:string;reviewDueAt:string|null;holdReviewDueAt:string|null;updatedAt:string;purgeEligibleAfterDecision:boolean};
export function parseDecisionResult(v:unknown,r:DecisionRequest,expectedEnvironment:AdminEnvironment):DecisionResult|null{
 if(!record(v)||v.environment!==expectedEnvironment||!uuid(v.auditId))return null;
 if(v.ok===false&&denialCodes.some(c=>c===v.code))return {ok:false,code:v.code as typeof denialCodes[number],auditId:v.auditId};
 if(v.ok!==true||!uuid(v.decisionId)||v.submissionId!==r.submissionId||v.action!==r.action||!boolean(v.legalHold)||!stamp(v.retentionDueAt)||!nullableStamp(v.reviewDueAt)||!nullableStamp(v.holdReviewDueAt)||!stamp(v.updatedAt)||!boolean(v.purgeEligibleAfterDecision))return null;
 return {ok:true,decisionId:v.decisionId,auditId:v.auditId,submissionId:r.submissionId,action:r.action,legalHold:v.legalHold,retentionDueAt:v.retentionDueAt,reviewDueAt:v.reviewDueAt,holdReviewDueAt:v.holdReviewDueAt,updatedAt:v.updatedAt,purgeEligibleAfterDecision:v.purgeEligibleAfterDecision};
}

/** ADM-12-D04 — Global hold review counts (mutually exclusive categories). */
export type HoldSummary={environment:AdminEnvironment;asOf:string;active:number;overdue:number;dueSoon:number;later:number;missing:number};
export function parseHoldSummary(v:unknown,expectedEnvironment:AdminEnvironment):HoldSummary|null {
 if(!record(v)||v.environment!==expectedEnvironment||typeof v.asOf!=="string"||!Number.isFinite(Date.parse(v.asOf)))return null;
 const keys=["active","overdue","dueSoon","later","missing"] as const;
 const values={} as Record<typeof keys[number],number>;
 for(const k of keys){const n=v[k];if(typeof n!=="number"||!Number.isSafeInteger(n)||n<0)return null;values[k]=n;}
 if(values.active!==values.overdue+values.dueSoon+values.later+values.missing)return null;
 return {environment:expectedEnvironment,asOf:v.asOf,...values};
}
