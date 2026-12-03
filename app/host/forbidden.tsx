import Link from "next/link";

export default function HostForbidden() {
  return (
    <section className="host-forbidden">
      <p className="host-eyebrow">HOST CONSOLE</p>
      <h1>Host access required</h1>
      <p>Sign in with a verified email address listed in the <code>ADMIN_EMAILS</code> environment variable.</p>
      <Link className="host-button secondary" href="/">Return to the quiz</Link>
    </section>
  );
}
