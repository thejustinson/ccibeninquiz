import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, ClipboardList, Home } from "lucide-react";

export default function HostLayout({ children }: { children: ReactNode }) {
  return (
    <div className="host-shell">
      <aside className="host-sidebar">
        <Link className="mini-brand" href="/host" aria-label="CCI Benin Quiz host console">
          <span>C</span>
          <strong>Host console</strong>
        </Link>
        <nav className="host-navigation" aria-label="Host navigation">
          <Link href="/host"><ClipboardList size={18} /> Events</Link>
          <Link href="/"><Home size={18} /> Player app</Link>
        </nav>
        <Link className="host-back-link" href="/"><ArrowLeft size={16} /> Back to quiz</Link>
      </aside>
      <main className="host-main">{children}</main>
    </div>
  );
}
