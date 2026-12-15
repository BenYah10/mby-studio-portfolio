/** ADM-12-C01 — retention jobs endpoint. */
import {retentionPost} from "@/lib/admin/admin-retention-http";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request){return retentionPost(request,"jobs");}
