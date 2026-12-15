/** ADM-12-D02-B — Controlled SQL calls, no retries, no direct table access. */
import "server-only";
import { getAdminEnvironment } from "./admin-environment";

import {getAdminDb} from "./admin-db";
import {assertVerifiedAdminIdentity,type VerifiedAdminIdentity} from "./auth-identity";
import {parseHoldSummary,parseDetail,parseDetailRequest,parseDecisionRequest,parseDecisionResult,type DecisionRequest} from "./admin-retention-management-contract";
export async function readRetentionDetail(identity:VerifiedAdminIdentity,submissionId:string){
 assertVerifiedAdminIdentity(identity,"aal2","administrative");
 if(!parseDetailRequest({submissionId}))throw new Error("Invalid detail request");
 const sql=getAdminDb();
 const rows=await sql`SELECT mby_admin.api_get_admin_retention_detail(${identity.userId}::uuid,${identity.authSessionId}::uuid,${submissionId}::uuid) AS result`;
 if(rows.length!==1)throw new Error("Invalid detail response");
 if(rows[0].result===null)return null;
 const detail=parseDetail(rows[0].result,submissionId,getAdminEnvironment().environment);if(!detail)throw new Error("Invalid detail response");return detail;
}
export async function applyRetentionDecision(identity:VerifiedAdminIdentity,request:DecisionRequest){
 assertVerifiedAdminIdentity(identity,"aal2","administrative");
 const r=parseDecisionRequest(request);if(!r)throw new Error("Invalid decision request");
 const sql=getAdminDb();
 // String timestamps must not pass through JavaScript Date (microsecond precision).
 const rows=await sql`SELECT mby_admin.api_apply_admin_retention_decision(${identity.userId}::uuid,${identity.authSessionId}::uuid,${r.submissionId}::uuid,${r.expectedUpdatedAt}::timestamptz,${r.action}::text,${r.reasonCode}::text,${r.justification}::text,${r.holdReviewDueAt}::timestamptz,${r.purgeRiskConfirmed}::boolean,${r.reviewChecks===null?null:sql.json(r.reviewChecks)}::jsonb) AS result`;
 const value=rows.length===1?parseDecisionResult(rows[0].result,r,getAdminEnvironment().environment):null;
 if(!value)throw new Error("Unconfirmed decision response");return value;
}

/** Read-only global hold review metrics. */
export async function readHoldSummary(identity:VerifiedAdminIdentity){
 assertVerifiedAdminIdentity(identity,"aal2","administrative");
 const sql=getAdminDb();
 const rows=await sql`SELECT mby_admin.api_get_admin_hold_summary(${identity.userId}::uuid,${identity.authSessionId}::uuid) AS result`;
 const summary=rows.length===1?parseHoldSummary(rows[0].result,getAdminEnvironment().environment):null;
 if(!summary)throw new Error("Invalid hold summary");return summary;
}
