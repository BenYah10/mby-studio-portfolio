/** ADM-11-C03 — Shared bounded read contracts, no server credentials. */
export type Kind = "history" | "notifications";
export const modules = ["all","recommendations","security","administration","contacts","infrastructure","retention","notifications","other"];
export const outcomes = ["all","success","denied","failure"];
export const statuses = ["all","pending","processing","sent","failed","cancelled"];
export const events = ["all","submission_received","recommendation_published","recommendation_withdrawn"];
export const languages = ["all","fr","en"];
export type Filters = { first:string; second:string; third:string; from:string|null; to:string|null; limit:number; offset:number };
export const initial: Filters = {first:"all",second:"all",third:"all",from:null,to:null,limit:20,offset:0};
function record(v:unknown): v is Record<string,unknown> {return !!v && typeof v === "object" && !Array.isArray(v);}
function count(v:unknown): v is number {return typeof v === "number" && Number.isSafeInteger(v) && v>=0;}
function member(v:unknown, options:string[]): v is string {return typeof v === "string" && options.includes(v);}
function date(v:unknown): v is string {return typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v));}
function inputDate(v:unknown): v is string|null {return v===null || (date(v) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v) && new Date(v).toISOString()===v);}
function text(v:unknown,max=100): v is string {return typeof v === "string" && Array.from(v).length<=max;}
function uuid(v:unknown): v is string {return typeof v==="string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);}
export function parseFilters(kind:Kind,v:unknown): Filters|null {
 if(!record(v) || Object.keys(v).length!==7 || Object.keys(v).some(k=>!Object.keys(initial).includes(k))) return null;
 const {first,second,third,from,to,limit,offset}=v;
 if(!member(first,kind==="history"?modules:statuses)||!member(second,kind==="history"?outcomes:events)||typeof third!=="string"||!(kind==="history"?/^[a-zA-Z0-9_.:-]{1,100}$/.test(third):languages.includes(third))||!inputDate(from)||!inputDate(to)||(from!==null&&to!==null&&from>=to)||!count(limit)||limit<1||limit>100||!count(offset)||offset>100000) return null;
 return {first,second,third,from,to,limit,offset};
}
export type HistoryItem={id:string;actorId:string|null;eventCode:string;module:string;objectType:string|null;objectId:string|null;outcome:string;reasonCode:string|null;createdAt:string};
export type NotificationItem={id:string;submissionId:string;eventType:string;language:string;status:string;attemptCount:number;createdAt:string;updatedAt:string;nextAttemptAt:string|null;processingStartedAt:string|null;sentAt:string|null;errorCode:string|null};
export type Page={summary:Record<string,number>;totalMatches:number;limit:number;offset:number;items:(HistoryItem|NotificationItem)[]};
export const historyCounts=["total","success","denied","failure","moderationSuccess"];
export const notificationCounts=["total","pending","processing","sent","failed","cancelled","expired"];
export function parsePage(kind:Kind,v:unknown,f:Filters):Page|null {
 if(!record(v)||!record(v.summary)||!count(v.totalMatches)||v.limit!==f.limit||v.offset!==f.offset||!Array.isArray(v.items)||v.items.length!==Math.min(f.limit,Math.max(0,v.totalMatches-f.offset))) return null;
 const summary:Record<string,number>={};
 for(const k of kind==="history"?historyCounts:notificationCounts){const n=v.summary[k];if(!count(n))return null;summary[k]=n;}
 if(v.totalMatches>summary.total || (kind==="history"?summary.success+summary.denied+summary.failure!==summary.total||summary.moderationSuccess>summary.success:summary.pending+summary.processing+summary.sent+summary.failed+summary.cancelled!==summary.total||summary.expired>summary.failed))return null;
 const items:Page["items"]=[];
 for(const r of v.items as unknown[]){
  if(!record(r)||!uuid(r.id)||!date(r.createdAt))return null;
  const {id,createdAt}=r;
  if(kind==="history"){
   const {actorId,eventCode,module,objectType,objectId,outcome,reasonCode}=r;
   if(!(actorId===null||uuid(actorId))||!text(eventCode)||!member(module,modules.slice(1))||!(objectType===null||text(objectType))||!(objectId===null||uuid(objectId))||!member(outcome,outcomes.slice(1))||!(reasonCode===null||text(reasonCode)))return null;
   items.push({id,createdAt,actorId,eventCode,module,objectType,objectId,outcome,reasonCode});
  }else{
   const {submissionId,eventType,language,status,attemptCount,updatedAt,nextAttemptAt,processingStartedAt,sentAt,errorCode}=r;
   if(!uuid(submissionId)||!member(eventType,events.slice(1))||!member(language,languages.slice(1))||!member(status,statuses.slice(1))||!count(attemptCount)||attemptCount>3||!date(updatedAt)||!(nextAttemptAt===null||date(nextAttemptAt))||!(processingStartedAt===null||date(processingStartedAt))||!(sentAt===null||date(sentAt))||!(errorCode===null||text(errorCode,64)))return null;
   items.push({id,createdAt,submissionId,eventType,language,status,attemptCount,updatedAt,nextAttemptAt,processingStartedAt,sentAt,errorCode});
  }
 }
 return {summary,totalMatches:v.totalMatches,limit:f.limit,offset:f.offset,items};
}
