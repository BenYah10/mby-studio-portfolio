/** ADM-11-C03 — history read endpoint. */
import {monitoringPost} from "@/lib/admin/admin-monitoring-http";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request){return monitoringPost(request,"history");}
