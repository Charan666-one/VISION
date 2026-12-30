"use client";

import { useActionState, useState, useTransition } from "react";
import { restateIdeaAction, retryAction } from "@/app/actions";
import { FormError, btnPrimary } from "./primitives";

/** A stopped stage, in plain language, with its option (Workflow Spec 7.3 and 8). */
export function StageProblem({ projectId, status, reason }: { projectId: string; status: string; reason: string | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const title = status === "paused_budget" ? "Paused: the project's model budget is used up" : status === "cancelled" ? "Cancelled" : "A step could not finish";
  return (
    <div role="status" className="mt-10 border-l-2 border-warning pl-4">
      <p className="text-[15px] font-semibold text-ink">{title}</p>
      {reason && <p className="mt-1 font-mono text-[12px] leading-5 text-ink-2">{reason}</p>}
      <p className="mt-2 text-[14px] leading-[22px] text-ink-2">
        {status === "paused_budget"
          ? "Raise VISION_BUDGET_USD for the worker, then retry. Work already done is kept."
          : "Retry runs only the steps that failed. Completed steps are not repeated."}
      </p>
      <FormError message={error} />
      <button
        type="button"
        disabled={pending}
        className={`${btnPrimary} mt-4`}
        onClick={() =>
          start(async () => {
            const r = await retryAction(projectId);
            setError(r.ok ? null : r.error);
          })
        }
      >
        {pending ? "Retrying…" : "Retry"}
      </button>
    </div>
  );
}

/** Intake waits for an English restatement (D21). The idea is replaced, not translated. */
export function RestateIdea({ projectId, message, idea }: { projectId: string; message: string | null; idea: string }) {
  const [state, action, pending] = useActionState(restateIdeaAction.bind(null, projectId), null);
  const [text, setText] = useState(idea);
  return (
    <form action={action} className="mt-10">
      <p className="border-l-2 border-warning pl-4 text-[15px] leading-6 text-ink">{message}</p>
      <label htmlFor="idea" className="label mt-8 block text-ink-3">
        Your idea, in English
      </label>
      <textarea
        id="idea"
        name="idea"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={6}
        maxLength={8000}
        className="mt-3 block w-full resize-y border-0 border-b border-line-strong bg-transparent pb-4 text-[17px] leading-7 text-ink focus:border-cyan focus:outline-none"
      />
      <FormError message={state && !state.ok ? state.error : null} />
      <button type="submit" disabled={pending || text.trim().length < 20} className={`${btnPrimary} mt-6`}>
        {pending ? "Starting…" : "Continue"}
      </button>
    </form>
  );
}
