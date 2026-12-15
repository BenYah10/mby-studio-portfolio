/** ADM-12-D02-B — Retention detail endpoint. */
import {retentionManagementPost} from "@/lib/admin/admin-retention-management-http";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request){return retentionManagementPost(request,"detail");}
