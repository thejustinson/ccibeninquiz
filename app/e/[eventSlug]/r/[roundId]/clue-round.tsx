"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Lightbulb, Send } from "lucide-react";
import { RoundCountdown } from "@/src/components/round-countdown";
import { finalizeCluesAtTimeout, getOpenRoundTiming, submitClueAction } from "./actions";

type ClueQuestion = {
  id: string;
  prompt: string;
  revealedClues: string[];
  result: { isCorrect: boolean; points: number } | null;
};

export function ClueRound({
  roundId,
  roundTitle,
  quizTitle,
  intro,
  questions,
  initialDeadline,
  initialSeconds,
}: {
  roundId: string;
  roundTitle: string;
  quizTitle: string;
  intro: string | null;
  questions: ClueQuestion[];
  initialDeadline: number | null;
  initialSeconds: number | null;
}) {
  const router = useRouter();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [timeoutError, setTimeoutError] = useState(false);
  const submittingRef = useRef(false);
  const answersRef = useRef(answers);
  const retryTimerRef = useRef<number | null>(null);
  answersRef.current = answers;

  useEffect(() => () => {
    if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
  }, []);

  async function submitAtTimeout() {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const result = await finalizeCluesAtTimeout(
        roundId,
        Object.entries(answersRef.current).map(([questionId, guess]) => ({ questionId, guess })),
      );
      if (result.done) {
        router.refresh();
        return;
      }
      retryTimerRef.current = window.setTimeout(() => {
        submittingRef.current = false;
        setSubmitting(false);
        void submitAtTimeout();
      }, 1000);
    } catch {
      submittingRef.current = false;
      setTimeoutError(true);
      setSubmitting(false);
    }
  }

  return (
    <main className="round-form-screen">
      <header className="round-form-topbar">
        <Link href="/" className="round-back-link"><ArrowLeft size={18} /><span>Back to rounds</span></Link>
        <span className="round-form-brand">CCI BENIN QUIZ</span>
        <RoundCountdown
          initialDeadline={initialDeadline}
          initialSeconds={initialSeconds}
          syncTiming={() => getOpenRoundTiming(roundId)}
          onClosed={() => router.refresh()}
          onExpire={submitAtTimeout}
        />
      </header>
      <div className="round-form-progress"><span style={{ width: "100%" }} /></div>

      <div className="round-form-content">
        <header className="round-form-heading">
          <p className="round-form-eyebrow">{quizTitle}</p>
          <h1>{roundTitle}</h1>
          {intro && <p className="round-form-intro">{intro}</p>}
          <p className="round-form-instructions">Read each clue in order. Earlier correct answers earn more points.</p>
        </header>

        {timeoutError && (
          <div className="round-form-error" role="alert">
            Time is up, but your remaining answers could not be submitted. Please refresh to see which answers were saved.
            <button type="button" onClick={() => void submitAtTimeout()}>Retry submission</button>
          </div>
        )}

        <div className="clue-question-list">
          {questions.map((question, index) => (
            <section className="round-question-card clue-question-card" key={question.id}>
              <div className="round-question-heading">
                <span className="round-question-number">{String(index + 1).padStart(2, "0")}</span>
                <span className="round-question-type">WHO AM I?</span>
                {question.result && (
                  <span className={`clue-result ${question.result.isCorrect ? "correct" : "incorrect"}`}>
                    {question.result.isCorrect ? `Correct · ${question.result.points} pts` : "Not correct · 0 pts"}
                  </span>
                )}
              </div>
              <h2 className="round-question-prompt">{question.prompt}</h2>
              {question.result ? (
                <p className="clue-complete-message"><Check size={16} /> Your answer is recorded.</p>
              ) : (
                <>
                  <ol className="clue-list">
                    {question.revealedClues.map((clue, clueIndex) => (
                      <li key={`${question.id}-${clueIndex}`}><span>{clueIndex + 1}</span><p>{clue}</p></li>
                    ))}
                  </ol>
                  <form className="clue-answer-form" action={submitClueAction}>
                    <input type="hidden" name="roundId" value={roundId} />
                    <input type="hidden" name="questionId" value={question.id} />
                    <label>
                      Your answer
                      <input
                        name="guess"
                        autoComplete="off"
                        maxLength={500}
                        value={answers[question.id] ?? ""}
                        onChange={(event) => {
                          const value = event.currentTarget.value;
                          setAnswers((current) => ({ ...current, [question.id]: value }));
                        }}
                      />
                    </label>
                    <div className="clue-actions">
                      <button className="clue-next-button" type="submit" name="intent" value="next">
                        <Lightbulb size={16} /> {question.revealedClues.length < 3 ? "Next clue" : "Give up"}
                      </button>
                      <button className="round-submit-button small" type="submit" name="intent" value="answer">
                        <Send size={15} /> Check answer
                      </button>
                    </div>
                  </form>
                </>
              )}
            </section>
          ))}
        </div>
        {submitting && <p className="round-timeout-status" role="status">Time is up. Saving your answers…</p>}
      </div>
    </main>
  );
}
