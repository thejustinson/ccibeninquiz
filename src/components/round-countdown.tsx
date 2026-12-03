"use client";

import { useEffect, useRef, useState } from "react";
import { Clock3 } from "lucide-react";

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

export function RoundCountdown({
  initialDeadline,
  initialSeconds,
  syncTiming,
  onClosed,
  onExpire,
}: {
  initialDeadline: number | null;
  initialSeconds: number | null;
  syncTiming: () => Promise<{ isOpen: boolean; deadline: number | null }>;
  onClosed: () => void;
  onExpire: () => void;
}) {
  const [deadline, setDeadline] = useState(initialDeadline);
  const [seconds, setSeconds] = useState(initialSeconds);
  const [syncFailed, setSyncFailed] = useState(false);
  const onExpireRef = useRef(onExpire);
  const syncTimingRef = useRef(syncTiming);
  const onClosedRef = useRef(onClosed);
  const deadlineRef = useRef(initialDeadline);
  const expiredRef = useRef(false);
  const closedRef = useRef(false);

  useEffect(() => {
    onExpireRef.current = onExpire;
    syncTimingRef.current = syncTiming;
    onClosedRef.current = onClosed;
  }, [onExpire, onClosed, syncTiming]);

  useEffect(() => {
    let active = true;
    async function sync() {
      try {
        const timing = await syncTimingRef.current();
        if (!active) return;
        setSyncFailed(false);
        if (!timing.isOpen) {
          if (!closedRef.current) {
            closedRef.current = true;
            onClosedRef.current();
          }
          return;
        }
        closedRef.current = false;
        if (deadlineRef.current !== timing.deadline) {
          deadlineRef.current = timing.deadline;
          setDeadline(timing.deadline);
          setSeconds(timing.deadline === null ? null : Math.max(0, Math.ceil((timing.deadline - Date.now()) / 1000)));
        }
      } catch {
        if (active) setSyncFailed(true);
      }
    }

    const intervalId = window.setInterval(() => {
      if (!document.hidden) void sync();
    }, 5000);
    const syncOnVisible = () => {
      if (!document.hidden) void sync();
    };
    document.addEventListener("visibilitychange", syncOnVisible);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", syncOnVisible);
    };
  }, []);

  useEffect(() => {
    if (deadline === null) {
      expiredRef.current = false;
      return;
    }
    if (deadline > Date.now()) expiredRef.current = false;
    const tick = () => {
      const next = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(next);
      if (next === 0 && !expiredRef.current) {
        expiredRef.current = true;
        onExpireRef.current();
      }
    };

    const intervalId = window.setInterval(tick, 1000);
    return () => window.clearInterval(intervalId);
  }, [deadline]);

  if (seconds === null) {
    return (
      <span className="round-timer-wrap">
        <span className="round-timer untimed"><Clock3 size={15} /> No timer</span>
        {syncFailed && <span className="round-timer-sync-error" role="status">Timer sync unavailable</span>}
      </span>
    );
  }

  return (
    <span className="round-timer-wrap">
      <span className={`round-timer ${seconds <= 60 ? "urgent" : ""}`} role="timer" aria-label={`${formatTime(seconds)} remaining`}>
        <span className="round-timer-dot" aria-hidden="true" />
        {formatTime(seconds)}
      </span>
      {syncFailed && <span className="round-timer-sync-error" role="status">Timer sync unavailable</span>}
    </span>
  );
}
