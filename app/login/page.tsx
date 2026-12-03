"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { authClient } from "@/src/lib/auth-client";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [awaitingVerification, setAwaitingVerification] = useState(false);
  const [verificationCode, setVerificationCode] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = mode === "signin"
        ? await authClient.signIn.email({ email, password, callbackURL: "/onboarding" })
        : await authClient.signUp.email({ email, password, name: email.split("@")[0], callbackURL: "/onboarding" });

      if (result.error) {
        setError(result.error.message ?? "Unable to continue.");
      } else if (mode === "signup" && result.data?.user && !result.data.user.emailVerified) {
        setAwaitingVerification(true);
      } else {
        router.push("/onboarding");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to continue.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyEmail(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await authClient.emailOtp.verifyEmail({ email, otp: verificationCode });
      if (result.error) {
        setError(result.error.message ?? "That verification code could not be accepted.");
      } else {
        router.push("/onboarding");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to verify your email.");
    } finally {
      setBusy(false);
    }
  }

  async function resendVerification() {
    setBusy(true);
    setError("");
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email,
        type: "email-verification",
      });
      if (result.error) setError(result.error.message ?? "Unable to send a new code.");
      else setError("A new verification code has been sent.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to send a new code.");
    } finally {
      setBusy(false);
    }
  }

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
          <h2>{awaitingVerification ? "Check your email" : mode === "signin" ? "Sign in" : "Create account"}</h2>
          {awaitingVerification ? (
            <>
              <p>Enter the verification code sent to {email}.</p>
              {error && <p className="form-error" role="status">{error}</p>}
              <form onSubmit={verifyEmail} className="login-form">
                <label htmlFor="verification-code">Verification code</label>
                <input
                  id="verification-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={verificationCode}
                  onChange={(event) => setVerificationCode(event.target.value)}
                  required
                />
                <button className="primary-action" type="submit" disabled={busy}>
                  {busy ? "Please wait…" : "Verify email"}
                </button>
              </form>
              <button className="mode-switch" type="button" onClick={resendVerification} disabled={busy}>
                Resend verification code
              </button>
            </>
          ) : (
            <>
              <button className="google-button" type="button" onClick={googleSignIn} disabled={busy}>
                Continue with Google
              </button>
              <div className="form-divider"><span>or</span></div>
            {error && <p className="form-error" role="alert">{error}</p>}
            <form onSubmit={submit} className="login-form">
              <label htmlFor="email">Email</label>
              <input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" />
              <label htmlFor="password">Password</label>
              <input id="password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} autoComplete={mode === "signin" ? "current-password" : "new-password"} />
              <button className="primary-action" type="submit" disabled={busy}>
                {busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
              </button>
            </form>
            <button className="mode-switch" type="button" onClick={() => setMode(mode === "signin" ? "signup" : "signin")}>
              {mode === "signin" ? "New participant? Create an account" : "Already registered? Sign in"}
            </button>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
