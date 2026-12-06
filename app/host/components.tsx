"use client";

import { useId, useRef, useState } from "react";
import type { ReactNode, MouseEvent, ChangeEvent } from "react";

const errorMessages: Record<string, string> = {
  "invalid-event": "Check the event title and slug, then try again.",
  "slug-taken": "That event slug is already in use.",
  "event-slug-taken": "That event URL slug is already used by another event.",
  "invalid-quiz": "Enter a valid quiz title.",
  "event-missing": "That event could not be found.",
  "invalid-event-points": "Enter a player, a bonus from 1 to 1,000 points, and a reason of 3 to 160 characters.",
  "player-missing": "That player profile could not be found.",
  "invalid-round": "Check the round details and try again.",
  "invalid-round-type": "Choose a valid round type.",
  "round-type-locked": "Round type can only be changed while the round is in Draft.",
  "round-has-questions": "Delete all questions before changing the round type. The answer formats are different.",
  "invalid-duration": "Choose a round time limit from 1 to 60 minutes, or choose no timer.",
  "quiz-missing": "That quiz could not be found.",
  "invalid-status": "That status change could not be applied.",
  "invalid-transition": "That round status change is not allowed.",
  "round-needs-question": "Add at least one question before opening this round.",
  "round-empty": "Add at least one question before replaying this round.",
  "round-has-submissions": "A round with submissions cannot be moved back to Draft.",
  "round-missing": "That round could not be found.",
  "invalid-question": "Check the question text and try again.",
  "invalid-options": "Add 2–6 options and choose a valid correct option.",
  "invalid-blanks": "Use sequential {{1}}, {{2}} placeholders and add accepted answers for each blank.",
  "invalid-clues": "Add all three clues and at least one accepted answer.",
  "question-locked": "Questions can only be added or removed while the round is in Draft.",
  "question-missing": "That question could not be found.",
  "question-has-submissions": "A question with player submissions cannot be deleted.",
  "delete-not-confirmed": "Deletion was not confirmed. Nothing was removed.",
};

const savedMessages: Record<string, string> = {
  details: "Round details saved.",
  "event-updated": "Event details saved.",
  question: "Question added.",
  "question-updated": "Question saved.",
  "question-deleted": "Question removed.",
  "event-deleted": "Event and its contents deleted.",
  "quiz-deleted": "Quiz and its rounds deleted.",
  "round-deleted": "Round and its questions deleted.",
  "round-replayed": "Replay created as an unopened draft with no timer. Open it when you're ready.",
  "points-added": "Event bonus points added.",
};

export function HostFeedback({ error, saved }: { error?: string; saved?: string }) {
  const errorMessage = error ? errorMessages[error] : undefined;
  const savedMessage = saved ? savedMessages[saved] : undefined;
  if (!errorMessage && !savedMessage) return null;
  return (
    <p className={`host-feedback ${errorMessage ? "error" : "success"}`} role={errorMessage ? "alert" : "status"}>
      {errorMessage ?? savedMessage}
    </p>
  );
}

export function ConfirmSubmit({
  children,
  message,
  className,
}: {
  children: ReactNode;
  message: string;
  className: string;
}) {
  function confirm(event: MouseEvent<HTMLButtonElement>) {
    if (!window.confirm(message)) event.preventDefault();
  }

  return <button className={className} type="submit" onClick={confirm}>{children}</button>;
}

export function ConfirmDeleteButton({
  children,
  message,
  className = "host-delete-button",
}: {
  children: ReactNode;
  message: string;
  className?: string;
}) {
  const dialogId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const confirmationRef = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState(false);

  function open(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    setTyped("");
    setError(false);
    dialogRef.current?.showModal();
  }

  function changeTyped(event: ChangeEvent<HTMLInputElement>) {
    setTyped(event.currentTarget.value);
    setError(false);
  }

  function confirmDelete() {
    if (typed !== "DELETE") {
      setError(true);
      return;
    }

    const form = triggerRef.current?.form;
    if (!form || !confirmationRef.current) return;
    confirmationRef.current.value = "DELETE";
    dialogRef.current?.close();
    form.requestSubmit();
  }

  return (
    <>
      <input ref={confirmationRef} type="hidden" name="confirmation" value="" />
      <button ref={triggerRef} className={className} type="button" onClick={open}>{children}</button>
      <dialog
        ref={dialogRef}
        className="host-delete-dialog"
        aria-labelledby={`${dialogId}-title`}
        aria-describedby={`${dialogId}-description`}
        role="alertdialog"
      >
        <div className="host-delete-modal">
          <span className="host-delete-modal-icon" aria-hidden="true">!</span>
          <p className="host-eyebrow">DESTRUCTIVE ACTION</p>
          <h2 id={`${dialogId}-title`}>Delete permanently?</h2>
          <p id={`${dialogId}-description`} className="host-delete-warning">{message}</p>
          <label className="host-delete-confirm-label" htmlFor={`${dialogId}-confirm`}>
            Type <code>DELETE</code> to confirm
            <input
              id={`${dialogId}-confirm`}
              autoComplete="off"
              autoFocus
              value={typed}
              onChange={changeTyped}
            />
          </label>
          {error && <p className="host-delete-error" role="alert">Enter DELETE exactly to continue.</p>}
          <div className="host-delete-modal-actions">
            <button type="button" className="host-button secondary" onClick={() => dialogRef.current?.close()}>
              Cancel
            </button>
            <button type="button" className="host-button danger" disabled={typed !== "DELETE"} onClick={confirmDelete}>
              Delete
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
