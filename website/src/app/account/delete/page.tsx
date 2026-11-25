"use client";
import { useState } from "react";
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signOut,
} from "firebase/auth";
import { firebaseAuth } from "@/lib/firebaseClient";
import { clearAuthSession, getAccessToken } from "@/services/authService";
import {
  submitDeletionRequest,
  deletionStatus,
} from "@/services/accountDeletionService";

export default function DeleteAccountPage() {
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [portal, setPortal] = useState("customer");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || accepted || confirmation !== "DELETE MY ACCOUNT") return;
    setBusy(true);
    setMessage("");
    let receiptAccepted = false;
    try {
      const user = firebaseAuth.currentUser;
      const accessToken =
        portal === "astrologer"
          ? localStorage.getItem("asp_astrologer_access_token")
          : getAccessToken();
      if (!user) throw new Error("SIGN_IN_REQUIRED");
      const uid = user.uid;
      if (
        user.providerData.some(
          (provider) => provider.providerId === "google.com",
        )
      ) {
        await reauthenticateWithPopup(user, new GoogleAuthProvider());
      } else if (
        user.email &&
        user.providerData.some((provider) => provider.providerId === "password")
      ) {
        await reauthenticateWithCredential(
          user,
          EmailAuthProvider.credential(user.email, password),
        );
      } else {
        throw new Error("PROVIDER_SUPPORT_REQUIRED");
      }
      if (firebaseAuth.currentUser?.uid !== uid)
        throw new Error("ACCOUNT_CHANGED");
      const expectedAccount = JSON.parse(
        localStorage.getItem("asp_user") ?? "null",
      )?.id;
      const receipt = await submitDeletionRequest(
        process.env.NEXT_PUBLIC_API_BASE_URL,
        accessToken ?? "",
        await user.getIdToken(true),
        confirmation,
        expectedAccount,
      );
      receiptAccepted = true;
      setAccepted(true);
      try {
        if (
          "trackingProof" in receipt &&
          typeof receipt.trackingProof === "string"
        )
          sessionStorage.setItem(
            "asp_deletion_tracking",
            receipt.trackingProof,
          );
      } catch {
        /* Provider revocation still runs if browser storage is unavailable. */
      }
      try {
        clearAuthSession();
        localStorage.removeItem("asp_astrologer_access_token");
      } finally {
        await signOut(firebaseAuth);
      }
      setMessage(
        "Deletion request recorded and account access disabled. Data erasure is pending retention and provider-cleanup review. This is not confirmation of completed deletion.",
      );
    } catch {
      if (!receiptAccepted)
        setMessage(
          "No confirmed deletion request. Sign in to the same Customer or Astrologer account, reauthenticate and retry, or contact support. If a connection failed after submission, ask support to verify the request first.",
        );
    } finally {
      setPassword("");
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="text-2xl font-bold">Astro Soul Path account deletion</h1>
      <p>
        Request deletion of your account and associated data. Available to
        Customers and Astrologers. You must sign in and verify the same account
        again.
      </p>
      <p>
        Submitting disables account access. Financial, consultation, dispute and
        audit records require retention review. No wallet balance, refund,
        payout or subscription charge is changed automatically. Cancelling a
        recurring store subscription may require its store management page.
      </p>
      <p>
        Personal data and provider cleanup must be completed separately.
        Retention reasons and completion timing must be communicated by support;
        this page does not promise immediate erasure.
      </p>
      <a href="/login">Sign in to your account</a>
      {" · "}
      <a href="/contact">Account deletion support</a>
      <form onSubmit={submit} className="grid gap-4 py-6">
        <label>
          Account portal
          <select
            value={portal}
            disabled={busy || accepted}
            onChange={(event) => setPortal(event.target.value)}
          >
            <option value="customer">Customer</option>
            <option value="astrologer">Astrologer</option>
          </select>
        </label>
        <label>
          Email password (Email sign-in only; Google sign-in uses its secure
          popup)
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            disabled={busy || accepted}
            onChange={(event) => setPassword(event.target.value)}
            className="block border p-2"
          />
        </label>
        <label>
          Type DELETE MY ACCOUNT to confirm
          <input
            value={confirmation}
            autoComplete="off"
            disabled={busy || accepted}
            onChange={(event) => setConfirmation(event.target.value)}
            className="block border p-2"
          />
        </label>
        <button
          disabled={busy || accepted || confirmation !== "DELETE MY ACCOUNT"}
          type="submit"
        >
          {busy ? "Verifying…" : "Verify identity and request deletion"}
        </button>
      </form>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          try {
            const proof = sessionStorage.getItem("asp_deletion_tracking");
            if (!proof) throw Error();
            const status = await deletionStatus(
              process.env.NEXT_PUBLIC_API_BASE_URL,
              proof,
            );
            setMessage(
              status?.state === "COMPLETED"
                ? "Account erasure completed under the recorded retention policy."
                : "Deletion request status: " +
                    String(status?.state ?? "unavailable"),
            );
          } catch {
            setMessage(
              "Status proof unavailable or expired. Use verified account recovery or contact support.",
            );
          }
        }}
      >
        Check deletion request status
      </button>
      <p role="status" aria-live="polite">
        {message}
      </p>
    </main>
  );
}
