import { forbidden, redirect } from "next/navigation";
import { auth } from "@/src/lib/auth";

type HostIdentity = {
  email?: string | null;
  emailVerified?: boolean;
};

export function isHostUser(user: HostIdentity | null | undefined) {
  if (!user?.email || !user.emailVerified) return false;

  const hostEmails = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

  return hostEmails.includes(user.email.trim().toLowerCase());
}

export async function requireHost() {
  const { data: session, error } = await auth.getSession();
  if (error) throw error;
  if (!session?.user) redirect("/login");
  if (!isHostUser(session.user)) forbidden();
  return session.user;
}
