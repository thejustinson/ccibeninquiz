"use client";

import { useState } from "react";
import Link from "next/link";
import { RiGoogleFill } from "@remixicon/react";
import { authClient } from "@/src/lib/auth-client";

export default function LoginPage() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function googleSignIn() {
    setBusy(true);
    setError("");
    try {
      const result = await authClient.signIn.social({ provider: "google", callbackURL: "/onboarding" });
      if (result.error) setError(result.error.message ?? "Unable to continue with Google.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to continue with Google.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-screen">
      <section className="login-art">
        <Link className="mini-brand login-brand" href="/login" aria-label="CCI Benin Quiz">
          <span>C</span><strong>CCI Benin Quiz</strong>
        </Link>
        <div className="login-art-copy">
          <p>REBOOT CAMP 2026</p>
          <h1>Play.<br />Learn.<br /><em>Rise.</em></h1>
        </div>
        <span className="login-shape" aria-hidden="true" />
      </section>

      <section className="login-panel">
        <div className="login-panel-inner">
          <p className="section-kicker">WELCOME</p>
          <h2>Sign in</h2>
          <button className="google-button" type="button" onClick={googleSignIn} disabled={busy}>
            <RiGoogleFill className="google-brand-icon" size={20} aria-hidden="true" />
            <span>{busy ? "Connecting to Google…" : "Continue with Google"}</span>
          </button>
          {error && <p className="form-error" role="alert">{error}</p>}
        </div>
      </section>
    </main>
  );
}
