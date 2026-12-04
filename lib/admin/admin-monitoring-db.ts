/** ADM-11-C03 — Verified identity, parameterized read-only SQL APIs. */
import "server-only";
import {getAdminDb} from "./admin-db";
import {assertVerifiedAdminIdentity,type VerifiedAdminIdentity} from "./auth-identity";
import {parseFilters,parsePage,type Kind,type Filters} from "./admin-monitoring-contract";
export async function readMonitoring(kind:Kind,identity:VerifiedAdminIdentity,filters:Filters){
 assertVerifiedAdminIdentity(identity,"aal2","administrative");
 const f=parseFilters(kind,filters);if(!f)throw new Error("Invalid monitoring filters");
 const sql=getAdminDb();
 const rows=kind==="history"?await sql`SELECT mby_admin.api_get_admin_history(${identity.userId}::uuid,${identity.authSessionId}::uuid,${f.first}::text,${f.second}::text,${f.third}::text,${f.from}::timestamptz,${f.to}::timestamptz,${f.limit}::integer,${f.offset}::integer) AS result`:await sql`SELECT mby_admin.api_get_admin_notifications(${identity.userId}::uuid,${identity.authSessionId}::uuid,${f.first}::text,${f.second}::text,${f.third}::text,${f.from}::timestamptz,${f.to}::timestamptz,${f.limit}::integer,${f.offset}::integer) AS result`;
 const page=rows.length===1?parsePage(kind,rows[0].result,f):null;
 if(!page)throw new Error("Invalid monitoring response");
 return page;
}
