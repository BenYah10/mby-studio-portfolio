/** ADM-12-C01 — Parameterized calls with verified identities. */
import "server-only";
import { getAdminEnvironment } from "./admin-environment";

import {getAdminDb} from "./admin-db";
import {assertVerifiedAdminIdentity,type VerifiedAdminIdentity} from "./auth-identity";
import {parseRequest,parseRetention,parseJobs,type RequestPage} from "./admin-retention-contract";
export async function readRetention(identity:VerifiedAdminIdentity,request:RequestPage){
 assertVerifiedAdminIdentity(identity,"aal2","administrative");
 const f=parseRequest(request);if(!f)throw new Error("Invalid retention request");
 const sql=getAdminDb();const rows=await sql`SELECT mby_admin.api_search_admin_retention(${identity.userId}::uuid,${identity.authSessionId}::uuid,${f.filter}::text,${f.limit}::integer,${f.offset}::integer,${f.search}::text) AS result`;
 const page=rows.length===1?parseRetention(rows[0].result,f,getAdminEnvironment().environment):null;if(!page)throw new Error("Invalid retention response");return page;
}
export async function readRetentionJobs(identity:VerifiedAdminIdentity){
 assertVerifiedAdminIdentity(identity,"aal2","administrative");const sql=getAdminDb();
 const rows=await sql`SELECT mby_admin.api_get_admin_retention_jobs(${identity.userId}::uuid,${identity.authSessionId}::uuid) AS result`;
 const page=rows.length===1?parseJobs(rows[0].result,getAdminEnvironment().environment):null;if(!page)throw new Error("Invalid retention jobs response");return page;
}
