export function deletionApi(base: string | undefined): string {
  if (!base) throw new Error("Account service unavailable");
  const url = new URL(base);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      ))
  )
    throw new Error("Account service unavailable");
  return base.replace(/\/+$/, "") + "/privacy/account";
}
export async function submitDeletionRequest(
  base: string | undefined,
  accessToken: string,
  firebaseIdToken: string,
  confirmation: string,
  expectedAccount: string | undefined,
  send: typeof fetch = fetch,
) {
  if (!firebaseIdToken || confirmation !== "DELETE MY ACCOUNT")
    throw new Error("Sign in again and confirm account deletion");
  const response = await send(deletionApi(base), {
    method: "POST",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify({
      operation: "REQUEST",
      firebaseIdToken,
      confirmation,
      expectedAccount,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (response.status !== 200)
    throw new Error(
      "Request not confirmed. Reauthenticate the same account or contact support.",
    );
  const body: unknown = await response.json();
  if (
    !body ||
    typeof body !== "object" ||
    !("success" in body) ||
    body.success !== true ||
    !("status" in body) ||
    body.status !== "REQUESTED" ||
    !("erasureCompleted" in body) ||
    body.erasureCompleted !== false ||
    !("accountAccess" in body) ||
    body.accountAccess !== "DISABLED"
  )
    throw new Error(
      "Request outcome could not be verified. Contact support before retrying.",
    );
  return body;
}
export async function deletionStatus(
  base: string | undefined,
  trackingProof: string,
  send: typeof fetch = fetch,
) {
  if (!trackingProof || trackingProof.length > 2048)
    throw new Error("Status proof unavailable");
  const response = await send(deletionApi(base), {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ operation: "TRACK", trackingProof }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Status could not be verified");
  const data = await response.json();
  if (data?.success !== true) throw new Error("Status could not be verified");
  return data.status;
}
