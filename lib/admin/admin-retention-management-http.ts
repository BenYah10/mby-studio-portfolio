import "server-only";
/**
 * MBY Consulting - Administrative retention management endpoints.
 *
 * Local TEST only.
 * Same-origin POST.
 * Independent session and RBAC verification.
 * No sensitive credentials in responses.
 */

import { NextResponse } from "next/server";

import {
  getAdminAuthConfig,
  isAdminAuthEnabled,
} from "@/lib/admin/auth-config";

import {
  readAdministrativeAccess,
} from "@/lib/admin/admin-session-service";

import {
  authorizeAdminSession,
} from "@/lib/admin/admin-session-db";

import {record,parseDetailRequest,parseDecisionRequest} from "./admin-retention-management-contract";
import {readHoldSummary,readRetentionDetail,applyRetentionDecision} from "./admin-retention-management-db";




const MAX_BODY_BYTES = 8192;

function respond(
  data: Record<string, unknown>,
  status: number
) {

  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store, private",
      "Pragma": "no-cache",
      "Expires": "0",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    },
  });

}

async function readBody(
  request: Request
): Promise<unknown> {

  const contentType =
    request.headers.get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();

  if (contentType !== "application/json") {
    return null;
  }

  const length =
    request.headers.get("content-length");

  if (
    length !== null &&
    (
      !/^[0-9]+$/.test(length) ||
      Number(length) > MAX_BODY_BYTES
    )
  ) {
    return null;
  }

  const reader = request.body?.getReader();

  if (!reader) return null;

  const chunks: Uint8Array[] = [];
  let size = 0;

  try {

    while (true) {

      const { done, value } = await reader.read();

      if (done) break;

      size += value.byteLength;

      if (size > MAX_BODY_BYTES) {

        await reader.cancel();

        return null;

      }

      chunks.push(value);

    }

    return JSON.parse(
      new TextDecoder(
        "utf-8",
        { fatal: true }
      ).decode(
        Buffer.concat(chunks, size)
      )
    );

  } catch {

    return null;

  } finally {

    reader.releaseLock();

  }

}

export async function retentionManagementPost(request: Request, kind: "detail" | "decide" | "holds") {

  if (!isAdminAuthEnabled()) {
    return respond({ code: "AUTH_DISABLED" }, 404);
  }

  try {

    const config = getAdminAuthConfig();

    const origin = new URL(config.origin);

    const internalOrigin =
      new URL(request.url).origin;

    const localInternalOriginAllowed =
      process.env.NODE_ENV === "development" &&
      !process.env.VERCEL &&
      !process.env.VERCEL_ENV &&
      process.env.MBY_ADMIN_ENVIRONMENT === "test" &&
      config.origin === "http://127.0.0.1:3000" &&
      internalOrigin === "http://localhost:3000";

    const fetchSite =
      request.headers.get("sec-fetch-site");

    if (
      request.method !== "POST" ||
      request.headers.get("host") !== origin.host ||
      request.headers.get("origin") !== config.origin ||
      (
        internalOrigin !== config.origin &&
        !localInternalOriginAllowed
      ) ||
      (
        fetchSite !== null &&
        fetchSite !== "same-origin"
      )
    ) {

      return respond(
        { code: "REQUEST_REJECTED" },
        403
      );

    }


    const body=await readBody(request);
    const detail=kind==="detail"?parseDetailRequest(body):null;
    const decision=kind==="decide"?parseDecisionRequest(body):null;
    const holds=kind==="holds"&&record(body)&&Object.keys(body).length===0;
    if(!detail&&!decision&&!holds)return respond({code:"INVALID_REQUEST"},400);
    const access=await readAdministrativeAccess("dashboard.read");
    if(access.result==="refresh_required"||access.result==="busy")return respond({code:"SESSION_REVALIDATION_REQUIRED"},409);
    if(access.result==="unavailable")return respond({code:"SERVICE_UNAVAILABLE"},503);
    if(access.result!=="authorized")return respond({code:"SESSION_DENIED"},401);
    if(!await authorizeAdminSession(access.identity,"retention.read"))return respond({code:"PERMISSION_DENIED"},403);
    if(holds){
      const data=await readHoldSummary(access.identity);
      if(!await authorizeAdminSession(access.identity,"retention.read"))return respond({code:"PERMISSION_DENIED"},403);
      return respond({code:"RETENTION_READY",...data},200);
    }
    if(detail){
      const data=await readRetentionDetail(access.identity,detail.submissionId);
      if(!data)return respond({code:"RECORD_NOT_FOUND"},404);
      if(!await authorizeAdminSession(access.identity,"retention.read"))return respond({code:"PERMISSION_DENIED"},403);
      const age=Date.now()-access.session.lastMfaAt.getTime();
      const canManage=age>=0&&age<300000&&await authorizeAdminSession(access.identity,"retention.manage");
      return respond({code:"RETENTION_DETAIL_READY",data,canManage},200);
    }
    if(!decision)return respond({code:"INVALID_REQUEST"},400);
    const age=Date.now()-access.session.lastMfaAt.getTime();
    if(age<0||age>=300000)return respond({code:"RECENT_MFA_REQUIRED"},403);
    if(!await authorizeAdminSession(access.identity,"retention.manage"))return respond({code:"PERMISSION_DENIED"},403);
    const result=await applyRetentionDecision(access.identity,decision);
    // Structured business denials have already committed their audit record.
    if(!result.ok)return respond({code:result.code},409);
    return respond({code:"RETENTION_DECISION_COMPLETED",decisionId:result.decisionId},200);
  }catch(error){
    const code=error&&typeof error==="object"&&"code" in error?error.code:null;
    if(code==="42501")return respond({code:"AUTHORIZATION_REVALIDATION_REQUIRED"},403);
    if(code==="40001"||code==="55P03")return respond({code:"stale_submission"},409);
    console.warn("[ADM-12] Retention management failed",typeof code==="string"&&/^[0-9A-Z]{5}$/.test(code)?code:"UNCLASSIFIED_ERROR");
    return respond({code:kind==="decide"?"OPERATION_RESULT_UNCERTAIN":"SERVICE_UNAVAILABLE"},503);
  }
}
