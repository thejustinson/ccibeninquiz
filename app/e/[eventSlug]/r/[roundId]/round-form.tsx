"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowLeft, Check, Clock3, Send } from "lucide-react";
import { RoundCountdown } from "@/src/components/round-countdown";
import { getOpenRoundTiming, submitRoundAnswers } from "./actions";
import { useRouter } from "next/navigation";

type ChoiceOption = { id: string; text: string };
type FormQuestion = {
  id: string;
  prompt: string;
  options?: ChoiceOption[];
  blankCount?: number;
};

function BlankPrompt({ question, index }: { question: FormQuestion; index: number }) {
  const parts = question.prompt.split(/(\{\{\d+\}\})/g);
  return (
    <p className="round-question-prompt">
      {parts.map((part, partIndex) => {
        const match = /^\{\{(\d+)\}\}$/.exec(part);
        if (!match) return <span key={partIndex}>{part}</span>;
        const blankNumber = Number(match[1]);
        return (
          <label className="round-blank-field" key={partIndex}>
            <span className="sr-only">Blank {blankNumber} for question {index}</span>
            <input name={`answer-${question.id}-${blankNumber}`} autoComplete="off" maxLength={500} />
          </label>
        );
      })}
    </p>
  );
}

export function RoundForm({
  roundId,
  roundTitle,
  quizTitle,
  intro,
  roundType,
  questions,
  initialDeadline,
  initialSeconds,
  error,
}: {
  roundId: string;
  roundTitle: string;
  quizTitle: string;
  intro: string | null;
  roundType: "binary" | "choice" | "blank";
  questions: FormQuestion[];
  initialDeadline: number | null;
  initialSeconds: number | null;
  error?: string;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const autoSubmittedRef = useRef(false);
  const [pending, setPending] = useState(false);

  function submitOnTimeout() {
    if (autoSubmittedRef.current) return;
    autoSubmittedRef.current = true;
    setPending(true);
    formRef.current?.requestSubmit();
  }

  function handleSubmit() {
    autoSubmittedRef.current = true;
    setPending(true);
  }

  const errorMessage = error === "already-submitted"
    ? "Your answers have already been submitted for this round."
    : error === "closed"
      ? "This round has closed. Answers can no longer be submitted."
      : error === "expired"
        ? "The round time has ended. Your filled-in answers were submitted if they reached the server in time."
        : error
          ? "We couldn't accept those answers. Please check the round status and try again."
          : null;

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
          onExpire={submitOnTimeout}
        />
      </header>

      <div className="round-form-progress" aria-label={`${questions.length} questions in this round`}>
        <span style={{ width: "100%" }} />
      </div>

      <div className="round-form-content">
        <header className="round-form-heading">
          <p className="round-form-eyebrow">{quizTitle}</p>
          <h1>{roundTitle}</h1>
          {intro && <p className="round-form-intro">{intro}</p>}
          <p className="round-form-instructions">Answer each question, then submit once when you&apos;re ready. Unanswered questions score zero.</p>
        </header>

        {errorMessage && <p className="round-form-error" role="alert">{errorMessage}</p>}

        <form ref={formRef} className="round-question-form" action={submitRoundAnswers} onSubmit={handleSubmit}>
          <input type="hidden" name="roundId" value={roundId} />
          {questions.map((question, index) => (
            <section className="round-question-card" key={question.id}>
              <div className="round-question-heading">
                <span className="round-question-number">{String(index + 1).padStart(2, "0")}</span>
                <span className="round-question-type">{roundType === "blank" ? "FILL IN THE BLANK" : roundType === "binary" ? "SCRIPTURE OR NOT" : "MULTIPLE CHOICE"}</span>
              </div>
              {roundType === "blank" ? (
                <BlankPrompt question={question} index={index + 1} />
              ) : (
                <>
                  <h2 className="round-question-prompt">{question.prompt}</h2>
                  <fieldset className="round-answer-options">
                    <legend className="sr-only">Choose an answer for question {index + 1}</legend>
                    {(roundType === "binary"
                      ? [{ id: "scripture", text: "Scripture" }, { id: "not_scripture", text: "Not scripture" }]
                      : question.options ?? []
                    ).map((option, optionIndex) => (
                      <label className="round-answer-option" key={option.id}>
                        <input type="radio" name={`answer-${question.id}`} value={option.id} />
                        <span className="round-option-index">{String.fromCharCode(65 + optionIndex)}</span>
                        <span className="round-option-text">{option.text}</span>
                        <Check className="round-option-check" size={17} aria-hidden="true" />
                      </label>
                    ))}
                  </fieldset>
                </>
              )}
            </section>
          ))}
          <footer className="round-form-submit-row">
            <p><Clock3 size={15} /> Your score is saved when you submit. You can only submit once.</p>
            <button className="round-submit-button" type="submit" disabled={pending}>
              <Send size={17} /> {pending ? "Submitting answers…" : "Submit answers"}
            </button>
          </footer>
        </form>
      </div>
    </main>
  );
}
