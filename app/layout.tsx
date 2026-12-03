import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CCI Benin Quiz",
  description: "Play quiz rounds and follow the CCI Benin Reboot Camp 2026 leaderboard.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
