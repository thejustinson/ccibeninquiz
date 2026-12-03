"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

export function LeaderboardAutoRefresh() {
  const router = useRouter();
  const refreshRef = useRef(router.refresh);

  useEffect(() => {
    refreshRef.current = router.refresh;
  }, [router]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (!document.hidden) refreshRef.current();
    }, 5000);
    const refreshOnVisible = () => {
      if (!document.hidden) refreshRef.current();
    };
    document.addEventListener("visibilitychange", refreshOnVisible);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", refreshOnVisible);
    };
  }, []);

  return <span className="leader-live-indicator"><RefreshCw size={13} /> Live - refreshes every 5 sec</span>;
}
