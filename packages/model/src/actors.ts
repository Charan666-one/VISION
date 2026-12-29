/** The engines that may write to the Project Model. HOLO is a render service and writes nothing (ADR-010). */
export const ENGINES = [
  "GENESIS",
  "COGNITO",
  "ORACLE",
  "VERITAS",
  "ATLAS",
  "NEXUS",
  "QUANTUM",
  "EVOLVE",
] as const;
export type EngineName = (typeof ENGINES)[number];

/** Every actor that can own a type or a field (Engine Contracts 2.3). */
export type Writer = EngineName | "user" | "CORE";

export const isEngine = (w: string): w is EngineName => (ENGINES as readonly string[]).includes(w);
