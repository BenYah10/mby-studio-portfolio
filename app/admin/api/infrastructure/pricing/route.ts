import { infrastructurePost } from "@/lib/admin/admin-infrastructure-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return infrastructurePost(request, "pricing");
}