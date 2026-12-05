/** ADM-12-D04 — Read-only global hold review metrics. */
import {retentionManagementPost} from "@/lib/admin/admin-retention-management-http";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request){return retentionManagementPost(request,"holds");}
