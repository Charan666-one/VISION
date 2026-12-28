"use client";

import { useState } from "react";
import { IDEA_TEXT } from "@/lib/example";
import { btnPrimary } from "../primitives";

/** GENESIS Stage 1: distraction-free idea input (UX spec 9). */
export function IdeaInput({ onBegin }: { onBegin: () => void }) {
  const [text, setText] = useState(IDEA_TEXT);
  const [showContext, setShowContext] = useState(false);
  const ready = text.trim().length >= 20;

  return (
    <div className="mx-auto w-full max-w-[760px] px-6 pb-24 pt-20 sm:pt-28">
      <h1 className="font-display text-[32px] font-medium leading-[38px] tracking-[-0.01em] sm:text-[40px] sm:leading-[46px]">
        What are we envisioning?
      </h1>
      <p className="mt-4 text-[17px] leading-7 text-ink-2">
        Describe your idea in your own words. It does not need to be technically complete.
      </p>

      <label htmlFor="idea" className="sr-only">
        Your idea
      </label>
      <textarea
        id="idea"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={6}
        className="mt-12 block w-full resize-none border-0 border-b border-line-strong bg-transparent pb-4 text-[18px] leading-[30px] text-ink placeholder:text-ink-3 focus:border-cyan focus:outline-none focus-visible:outline-none"
        placeholder="For example: an app that helps students…"
      />
      <div className="mt-2 flex justify-between font-mono text-[12px] text-ink-3">
        <span>Example text pre-filled for this prototype</span>
        <span className="tabular">{text.length} / 8000</span>
      </div>

      <div className="mt-10">
        <button
          type="button"
          aria-expanded={showContext}
          onClick={() => setShowContext((v) => !v)}
          className="flex items-center gap-2 text-[14px] text-ink-2 hover:text-ink"
        >
          <span aria-hidden="true" className={`inline-block transition-transform duration-[140ms] ${showContext ? "rotate-90" : ""}`}>
            ›
          </span>
          Add context (optional)
        </button>
        {showContext && (
          <div className="mt-6 grid grid-cols-1 gap-x-8 gap-y-5 border-l border-line pl-5 sm:grid-cols-2">
            <Field label="Purpose">
              <select defaultValue="academic" className={inputCls}>
                <option value="academic">Academic project</option>
                <option value="personal">Personal project</option>
                <option value="startup">Startup</option>
                <option value="hackathon">Hackathon</option>
              </select>
            </Field>
            <Field label="Deadline">
              <input type="date" defaultValue="2027-04-30" className={inputCls} />
            </Field>
            <Field label="Team size">
              <input type="number" min={1} max={5} defaultValue={3} className={inputCls} />
            </Field>
            <Field label="Skill level">
              <select defaultValue="intermediate" className={inputCls}>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </Field>
            <Field label="Hours per week, each">
              <input type="text" defaultValue="6–10" className={inputCls} />
            </Field>
          </div>
        )}
      </div>

      <div className="mt-14 flex items-center gap-4">
        <button type="button" disabled={!ready} onClick={onBegin} className={btnPrimary}>
          Begin understanding
        </button>
        <span className="text-[13px] text-ink-3">Text and links only in v1. File attachments come later.</span>
      </div>
    </div>
  );
}

const inputCls =
  "mt-1.5 block h-9 w-full rounded-[6px] border border-line-strong bg-raised px-3 text-[14px] text-ink focus:border-cyan focus:outline-none";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label text-ink-3">{label}</span>
      {children}
    </label>
  );
}
