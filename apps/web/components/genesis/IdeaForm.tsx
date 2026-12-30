"use client";

import { useActionState, useState } from "react";
import { createProjectAction } from "@/app/actions";
import { FormError, btnPrimary, inputCls } from "../primitives";

/** GENESIS Stage 1: distraction-free idea input (UX spec 9). Context fields map 1:1 to ProjectContext. */
export function IdeaForm() {
  const [state, action, pending] = useActionState(createProjectAction, null);
  const [text, setText] = useState("");
  const [showContext, setShowContext] = useState(false);
  const ready = text.trim().length >= 20;

  return (
    <form action={action} className="mx-auto w-full max-w-[760px] px-6 pb-24 pt-14 sm:pt-24">
      <h1 className="font-display text-[32px] font-medium leading-[38px] tracking-[-0.01em] sm:text-[40px] sm:leading-[46px]">What are we envisioning?</h1>
      <p className="mt-4 text-[17px] leading-7 text-ink-2">Describe your idea in your own words. It does not need to be technically complete.</p>

      <label htmlFor="idea" className="sr-only">
        Your idea
      </label>
      <textarea
        id="idea"
        name="idea"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={8}
        maxLength={8000}
        required
        className="mt-12 block w-full resize-y border-0 border-b border-line-strong bg-transparent pb-4 text-[18px] leading-[30px] text-ink placeholder:text-ink-3 focus:border-cyan focus:outline-none focus-visible:outline-none"
        placeholder="For example: a web app that helps students in my club find study partners for the same courses…"
      />
      <div className="mt-2 flex justify-between font-mono text-[12px] text-ink-3">
        <span>{ready ? "Ready" : "At least 20 characters"}</span>
        <span className="tabular">{text.length} / 8000</span>
      </div>

      <div className="mt-10">
        <button type="button" aria-expanded={showContext} aria-controls="context" onClick={() => setShowContext((v) => !v)} className="flex items-center gap-2 text-[14px] text-ink-2 hover:text-ink">
          <span aria-hidden="true" className={`inline-block transition-transform duration-[140ms] ${showContext ? "rotate-90" : ""}`}>
            ›
          </span>
          Add context (optional)
        </button>
        {/* Kept mounted so the defaults are always submitted. */}
        <div id="context" hidden={!showContext} className="mt-6 grid grid-cols-1 gap-x-8 gap-y-5 border-l border-line pl-5 sm:grid-cols-2">
          <Field label="Purpose">
            <select name="purpose" defaultValue="academic" className={`${inputCls} h-9`}>
              <option value="academic">Academic project</option>
              <option value="personal">Personal project</option>
              <option value="startup">Startup</option>
              <option value="hackathon">Hackathon</option>
              <option value="other">Other</option>
            </select>
          </Field>
          <Field label="Deadline">
            <input type="date" name="deadline" className={`${inputCls} h-9`} />
          </Field>
          <Field label="Team size">
            <input type="number" name="team_size" min={1} max={50} defaultValue={1} className={`${inputCls} h-9`} />
          </Field>
          <Field label="Skill level">
            <select name="skill_level" defaultValue="intermediate" className={`${inputCls} h-9`}>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </Field>
          <fieldset className="sm:col-span-2">
            <legend className="label text-ink-3">Hours per week, each person</legend>
            <div className="mt-1.5 flex items-center gap-3">
              <input type="number" name="hours_low" min={1} max={80} aria-label="Fewest hours per week" placeholder="from" className={`${inputCls} mt-0 h-9 w-28`} />
              <span className="text-ink-3">to</span>
              <input type="number" name="hours_high" min={1} max={80} aria-label="Most hours per week" placeholder="to" className={`${inputCls} mt-0 h-9 w-28`} />
            </div>
          </fieldset>
        </div>
      </div>

      <FormError message={state && !state.ok ? state.error : null} />
      <div className="mt-14 flex flex-wrap items-center gap-4">
        <button type="submit" disabled={!ready || pending} className={btnPrimary}>
          {pending ? "Starting…" : "Begin understanding"}
        </button>
        <span className="text-[13px] text-ink-3">Text and links only in v1. Ideas are planned in English.</span>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label text-ink-3">{label}</span>
      {children}
    </label>
  );
}
