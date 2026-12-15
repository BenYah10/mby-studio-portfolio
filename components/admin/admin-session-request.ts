/**
 * MBY Consulting - Same-origin session requests.
 * No browser token storage.
 */

export type SessionEndpoint =
  | "refresh"
  | "activity"
  | "logout";

export async function requestAdminSession(
  endpoint: SessionEndpoint
): Promise<{
  code: string;
  status: number;
}> {

  const response = await fetch(
    "/admin/api/auth/session/" + endpoint + "/",
    {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
      },
      body: "{}",
      signal: AbortSignal.timeout(60_000),
    }
  );

  const value: unknown = await response.json();

  if (
    !value ||
    typeof value !== "object" ||
    !("code" in value) ||
    typeof value.code !== "string"
  ) {

    throw new Error(
      "Invalid session response"
    );

  }

  return {
    code: value.code,
    status: response.status,
  };

}
