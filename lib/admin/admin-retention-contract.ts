import type { AdminEnvironment } from "./admin-environment-policy";
/** ADM-12-C01 — Explicit read-only contracts. */
export const filters=["all","scheduled","due_soon","purge_eligible","legal_hold","publication_protected","review_due","review_overdue"] as const;
export type Filter=typeof filters[number];
export type RequestPage={filter:Filter;limit:number;offset:number;search:string};
export const initial:RequestPage={filter:"all",limit:20,offset:0,search:""};
function rec(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==="object"&&!Array.isArray(v);}
function count(v:unknown):v is number{return typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;}
function str(v:unknown):v is string{return typeof v==="string"&&v.length>0&&v.length<=200;}
function uuid(v:unknown):v is string{return typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);}
function date(v:unknown):v is string{return typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T/.test(v)&&Number.isFinite(Date.parse(v));}
function nullableDate(v:unknown):v is string|null{return v===null||date(v);}
function bool(v:unknown):v is boolean{return typeof v==="boolean";}
export function parseRequest(v:unknown):RequestPage|null{
 if(!rec(v)||Object.keys(v).length!==4||typeof v.search!=="string"||v.search.length>240||!filters.some(f=>f===v.filter)||!count(v.limit)||v.limit<1||v.limit>100||!count(v.offset)||v.offset>100000)return null;
 return {filter:v.filter as Filter,limit:v.limit,offset:v.offset,search:v.search.trim()};
}
export function parseJobsRequest(v:unknown){return rec(v)&&Object.keys(v).length===0;}
const summaryKeys=["total","dueSoon","deadlinesReached","purgeEligible","legalHold","publicationProtected","protectedTotal","reviewDue","reviewOverdue"] as const;
const jobSummaryKeys=["expectedJobs","configuredJobs","activeJobs","inactiveJobs","missingJobs","executionsRecorded","successfulExecutions","failedExecutions","inProgressExecutions","otherExecutions"] as const;
function counts<K extends string>(v:unknown,keys:readonly K[]):Record<K,number>|null{
 if(!rec(v))return null;const out={} as Record<K,number>;for(const key of keys){const n=v[key];if(!count(n))return null;out[key]=n;}return out;
}
export type RetentionItem={id:string;authorName:string;submissionStatus:string;retentionDueAt:string;reviewDueAt:string|null;legalHold:boolean;publicationProtected:boolean;purgeEligible:boolean;dueSoon:boolean;reviewDue:boolean;reviewOverdue:boolean;createdAt:string;updatedAt:string};
export type PurgeItem={id:string;eventAt:string;eventType:string;deletedCount:number};
export type RetentionPage={environment:AdminEnvironment;asOf:string;summary:Record<typeof summaryKeys[number],number>;policy:{initialRetentionDays:number;consentVersion:string};purgeSummary:{recordedEvents:number;recordedDeleted:number;recordedDeleted30Days:number;lastEventAt:string|null};recentPurges:PurgeItem[];totalMatches:number;limit:number;offset:number;items:RetentionItem[]};
export function parseRetention(v:unknown,f:RequestPage,expectedEnvironment:AdminEnvironment):RetentionPage|null{
 if(!rec(v)||v.environment!==expectedEnvironment||!date(v.asOf)||!count(v.totalMatches)||v.limit!==f.limit||v.offset!==f.offset||!Array.isArray(v.items)||v.items.length!==Math.min(f.limit,Math.max(0,v.totalMatches-f.offset))||!rec(v.policy)||!count(v.policy.initialRetentionDays)||v.policy.initialRetentionDays<1||!str(v.policy.consentVersion)||!rec(v.purgeSummary)||!Array.isArray(v.recentPurges)||v.recentPurges.length>20)return null;
 const summary=counts(v.summary,summaryKeys);const p=counts(v.purgeSummary,["recordedEvents","recordedDeleted","recordedDeleted30Days"] as const);
 if(!summary||!p||!nullableDate(v.purgeSummary.lastEventAt)||v.totalMatches>summary.total||summaryKeys.some(k=>summary[k]>summary.total)||p.recordedDeleted30Days>p.recordedDeleted||summary.reviewOverdue>summary.reviewDue)return null;
 const items:RetentionItem[]=[];
 for(const r of v.items as unknown[]){if(!rec(r)||!uuid(r.id)||typeof r.authorName!=="string"||r.authorName.trim().length<2||r.authorName.length>240||!str(r.submissionStatus)||!date(r.retentionDueAt)||!nullableDate(r.reviewDueAt)||!bool(r.legalHold)||!bool(r.publicationProtected)||!bool(r.purgeEligible)||!bool(r.dueSoon)||!bool(r.reviewDue)||!bool(r.reviewOverdue)||!date(r.createdAt)||!date(r.updatedAt))return null;
 if((r.legalHold||r.publicationProtected)&&(r.purgeEligible||r.dueSoon))return null;
 items.push({id:r.id,authorName:r.authorName,submissionStatus:r.submissionStatus,retentionDueAt:r.retentionDueAt,reviewDueAt:r.reviewDueAt,legalHold:r.legalHold,publicationProtected:r.publicationProtected,purgeEligible:r.purgeEligible,dueSoon:r.dueSoon,reviewDue:r.reviewDue,reviewOverdue:r.reviewOverdue,createdAt:r.createdAt,updatedAt:r.updatedAt});}
 const recentPurges:PurgeItem[]=[];for(const r of v.recentPurges as unknown[]){if(!rec(r)||!uuid(r.id)||!date(r.eventAt)||!str(r.eventType)||!count(r.deletedCount))return null;recentPurges.push({id:r.id,eventAt:r.eventAt,eventType:r.eventType,deletedCount:r.deletedCount});}
 return {environment:expectedEnvironment,asOf:v.asOf,summary,policy:{initialRetentionDays:v.policy.initialRetentionDays,consentVersion:v.policy.consentVersion},purgeSummary:{...p,lastEventAt:v.purgeSummary.lastEventAt},recentPurges,totalMatches:v.totalMatches,limit:f.limit,offset:f.offset,items};
}
const itemCounts=["executionsRecorded","successfulExecutions","failedExecutions","inProgressExecutions","otherExecutions"] as const;
export type JobItem=Record<typeof itemCounts[number],number>&{jobId:number|null;jobName:string;category:string;present:boolean;active:boolean;schedule:string|null;earliestRecordedStart:string|null;lastStartedAt:string|null;lastFinishedAt:string|null;lastStatus:string|null;lastDurationMs:number|null;lastSuccessAt:string|null;lastFailureAt:string|null};
export type JobsPage={environment:AdminEnvironment;asOf:string;cronTimezone:string;historyWindowDays:number;summary:Record<typeof jobSummaryKeys[number],number>;items:JobItem[]};
export function parseJobs(v:unknown,expectedEnvironment:AdminEnvironment):JobsPage|null{
 if(!rec(v)||v.environment!==expectedEnvironment||!date(v.asOf)||!str(v.cronTimezone)||v.historyWindowDays!==30||!Array.isArray(v.items)||v.items.length!==5)return null;
 const summary=counts(v.summary,jobSummaryKeys);if(!summary||summary.expectedJobs!==5||summary.configuredJobs+summary.missingJobs!==5||summary.activeJobs+summary.inactiveJobs!==summary.configuredJobs)return null;
 const items:JobItem[]=[];for(const r of v.items as unknown[]){if(!rec(r)||!(count(r.jobId)||(expectedEnvironment==="production"&&r.jobId===null))||!str(r.jobName)||!str(r.category)||!bool(r.present)||!bool(r.active)||!(r.schedule===null||str(r.schedule))||!nullableDate(r.earliestRecordedStart)||!nullableDate(r.lastStartedAt)||!nullableDate(r.lastFinishedAt)||!(r.lastStatus===null||str(r.lastStatus))||!(r.lastDurationMs===null||count(r.lastDurationMs))||!nullableDate(r.lastSuccessAt)||!nullableDate(r.lastFailureAt))return null;
 const c=counts(r,itemCounts);if(!c||c.executionsRecorded!==c.successfulExecutions+c.failedExecutions+c.inProgressExecutions+c.otherExecutions||(!r.present&&r.active)||(r.present&&r.jobId===null)||(expectedEnvironment==="production"&&!r.present&&r.jobId!==null))return null;
 items.push({...c,jobId:r.jobId,jobName:r.jobName,category:r.category,present:r.present,active:r.active,schedule:r.schedule,earliestRecordedStart:r.earliestRecordedStart,lastStartedAt:r.lastStartedAt,lastFinishedAt:r.lastFinishedAt,lastStatus:r.lastStatus,lastDurationMs:r.lastDurationMs,lastSuccessAt:r.lastSuccessAt,lastFailureAt:r.lastFailureAt});}
 if(new Set(items.map(i=>i.jobName)).size!==5||(expectedEnvironment==="test"&&new Set(items.map(i=>i.jobId)).size!==5)||new Set(items.filter(i=>i.present).map(i=>i.jobId)).size!==items.filter(i=>i.present).length||items.filter(i=>i.present).length!==summary.configuredJobs||items.filter(i=>i.active).length!==summary.activeJobs||itemCounts.some(k=>items.reduce((s,i)=>s+i[k],0)!==summary[k]))return null;
 return {environment:expectedEnvironment,asOf:v.asOf,cronTimezone:v.cronTimezone,historyWindowDays:30,summary,items};
}
