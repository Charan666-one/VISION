import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXIT_GATES, GATE_IDS, STAGE_TASKS, TRANSITIONS } from "../src";

const spec = readFileSync(join(import.meta.dirname, "../../../docs/WORKFLOW_SPEC.md"), "utf8");

describe("the workflow definition agrees with the approved Workflow Spec", () => {
  it("has exactly the transitions of the state diagram", () => {
    const diagram = spec.slice(spec.indexOf("## 2. The State Machine"), spec.indexOf("## 3. Stage Specifications"));
    const edges = [...diagram.matchAll(/^\s+(\w+) --> (\w+)/gm)].map((m) => `${m[1]}>${m[2]}`).filter((e) => !e.includes("*"));
    const code = Object.entries(TRANSITIONS).flatMap(([from, evs]) => Object.values(evs).map((to) => `${from}>${to}`));
    expect(new Set(code)).toEqual(new Set(edges));
  });

  it("runs each stage's tasks with the engines its row names", () => {
    const table = spec.slice(spec.indexOf("## 3. Stage Specifications"), spec.indexOf("### 3.1"));
    for (const [stage, groups] of Object.entries(STAGE_TASKS)) {
      const row = table.split("\n").find((l) => l.startsWith(`| **${stage}**`));
      expect(row, stage).toBeTruthy();
      for (const t of groups!.flat()) if (t.engine !== "CORE") expect(row!, `${stage}: ${t.engine}`).toContain(t.engine);
    }
  });

  it("uses only known gates at stage exits", () => {
    for (const gates of Object.values(EXIT_GATES)) for (const g of gates!) expect(GATE_IDS).toContain(g);
  });
});
