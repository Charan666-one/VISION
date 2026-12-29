import type { ProducedBy, Writer } from "@vision/model";

export type Step = 1 | 2 | 3 | 4 | 5;

/** One problem found by a pipeline step. `op` is the operation's index in the proposal (null = the whole proposal). */
export interface Issue {
  step: Step;
  code: string;
  message: string;
  op: number | null;
}

/**
 * What the caller should do after a rejection (Engine Contracts 1.5):
 * - repair: send the issues back with the same input (step 1: up to 2 repairs; step 5: 1 retry);
 * - regenerate: ask for design level instead of implementation (step 4: 1 regeneration);
 * - refresh: re-run with fresh input, because the model moved on (optimistic concurrency, Spec 4.4);
 * - none: a defect; never retried (step 2).
 */
export type RetryHint = "repair" | "regenerate" | "refresh" | "none";

export type SubmitResult =
  | {
      status: "committed";
      changesetId: string;
      projectVersion: number;
      /** temp_ref → assigned key, for created entities. */
      keys: Record<string, string>;
      /** Operations dropped without rejecting the proposal (steps 3, 4 and limits), each with an OpenQuestion. */
      dropped: Issue[];
      /** Keys of OpenQuestions created by this commit. */
      questions: string[];
    }
  | { status: "rejected"; step: Step; retry: RetryHint; issues: Issue[] };

export interface SubmitContext {
  projectId: string;
  /** Who is writing. Taken from the job, never from the proposal text. */
  writer: Writer;
  producedBy: ProducedBy;
  origin: "engine_proposal" | "checkpoint_decision" | "user_edit" | "system";
  originRef?: string | null;
  /**
   * How many times this task was already sent back by step 4. After one regeneration,
   * flagged operations are dropped and recorded as OpenQuestions (Engine Contracts 1.5).
   */
  boundaryRegenerations?: number;
}
