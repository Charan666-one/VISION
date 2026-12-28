/**
 * Example project for the design prototype.
 *
 * ILLUSTRATIVE DATA ONLY. Written by hand to show the interface, not generated
 * by VISION and not research results. Shapes follow docs/PROJECT_MODEL_SPEC.md.
 */

export type Provenance = "user" | "inferred" | "confirmed" | "uncertain";

export type EngineCode = "GN" | "CG" | "OR" | "VR" | "NX" | "AT" | "QT" | "HL" | "EV" | "VC";

export const ENGINES: Record<EngineCode, { name: string; purpose: string }> = {
  GN: { name: "GENESIS", purpose: "Understands and reconstructs the idea" },
  CG: { name: "COGNITO", purpose: "Explains the knowledge required" },
  OR: { name: "ORACLE", purpose: "Investigates existing work" },
  VR: { name: "VERITAS", purpose: "Validates feasibility and originality" },
  NX: { name: "NEXUS", purpose: "Maps dependencies and data flows" },
  AT: { name: "ATLAS", purpose: "Designs the architecture" },
  QT: { name: "QUANTUM", purpose: "Estimates effort, cost and risk" },
  HL: { name: "HOLO", purpose: "Renders the blueprint visually" },
  EV: { name: "EVOLVE", purpose: "Explores alternatives" },
  VC: { name: "VISION CORE", purpose: "Coordinates and keeps the model consistent" },
};

export const IDEA_TEXT =
  "An app where I upload my lecture notes, and it quizzes me before exams and plans my revision so I stop cramming the night before.";

export const PROJECT = {
  name: "StudyMate",
  oneLine: "Turns a student's own lecture notes into timed practice quizzes and a revision plan.",
  classification: ["Web app", "LLM app", "Academic"],
  context: { deadline: "2027-04-30", team: 3, skill: "Intermediate", hours: "6–10 h/week each" },
};

export interface PerceptionItem {
  key: string;
  label: string;
  detail: string;
  provenance: Provenance;
  /** For inferred items: the phrase of the user's idea it came from (D3). */
  source?: string;
  note?: string;
}

export const PROBLEM: PerceptionItem = {
  key: "PRB-001",
  label: "Students revise late and passively",
  detail:
    "Students leave revision until the night before exams and reread notes instead of testing themselves, so they retain less than they expect.",
  provenance: "inferred",
  source: "so I stop cramming the night before",
};

export const USERS: PerceptionItem[] = [
  { key: "PER-001", label: "Student", detail: "Primary user. Uploads notes, takes quizzes, follows the plan.", provenance: "user", source: "I upload my lecture notes" },
  { key: "PER-002", label: "Tutor", detail: "Might assign quizzes to a class. Not mentioned in the idea.", provenance: "uncertain", note: "Is a tutor role in scope for v1?" },
];

export const INPUTS: PerceptionItem[] = [
  { key: "SIN-001", label: "Lecture notes (PDF)", detail: "Files the student uploads.", provenance: "user", source: "I upload my lecture notes" },
  { key: "SIN-002", label: "Exam dates", detail: "When each exam takes place.", provenance: "user", source: "before exams" },
  { key: "SIN-003", label: "Quiz answers", detail: "The student's answers, used to measure mastery.", provenance: "inferred", source: "it quizzes me" },
];

export const PROCESSING: PerceptionItem[] = [
  { key: "PRC-001", label: "Extract topics", detail: "Find the topics and key facts in each set of notes.", provenance: "inferred", source: "upload my lecture notes" },
  { key: "PRC-002", label: "Generate quiz questions", detail: "Write questions from the extracted topics. Uses a language model.", provenance: "inferred", source: "it quizzes me" },
  { key: "PRC-003", label: "Plan revision", detail: "Measure mastery from quiz answers, then spread topics across the days before each exam.", provenance: "user", source: "plans my revision" },
];

export const OUTPUTS: PerceptionItem[] = [
  { key: "SOUT-001", label: "Practice quizzes", detail: "Short timed quizzes per topic.", provenance: "user", source: "it quizzes me" },
  { key: "SOUT-002", label: "Revision plan", detail: "A day-by-day plan up to each exam.", provenance: "user", source: "plans my revision" },
  { key: "SOUT-003", label: "Mastery overview", detail: "Which topics are weak. Not mentioned, but needed for weighting.", provenance: "uncertain", note: "Should students see mastery scores directly?" },
];

/** Which processing step consumes which inputs and produces which outputs (construction lines). */
export const FLOWS: { from: string; to: string }[] = [
  { from: "SIN-001", to: "PRC-001" },
  { from: "PRC-001", to: "PRC-002" },
  { from: "PRC-002", to: "SOUT-001" },
  { from: "SIN-003", to: "PRC-003" },
  { from: "SIN-002", to: "PRC-003" },
  { from: "PRC-003", to: "SOUT-002" },
  { from: "PRC-003", to: "SOUT-003" },
];

export const FEATURES: PerceptionItem[] = [
  { key: "FEAT-001", label: "Notes library", detail: "Upload, list and remove lecture notes.", provenance: "user", source: "I upload my lecture notes" },
  { key: "FEAT-002", label: "Practice quizzes", detail: "Quizzes generated from the student's own notes.", provenance: "user", source: "it quizzes me" },
  { key: "FEAT-003", label: "Revision planner", detail: "A plan that adapts to exam dates and weak topics.", provenance: "user", source: "plans my revision" },
  { key: "FEAT-004", label: "Progress insight", detail: "A view of mastery per topic.", provenance: "uncertain", note: "Depends on SOUT-003." },
];

export const BLOCKS: PerceptionItem[] = [
  { key: "BLK-001", label: "Web client", detail: "Where students upload notes, take quizzes and see the plan.", provenance: "inferred", source: "An app" },
  { key: "BLK-002", label: "Notes processing", detail: "Reads uploaded PDFs and extracts topics.", provenance: "inferred", source: "upload my lecture notes" },
  { key: "BLK-003", label: "Question generation", detail: "Creates quiz questions with a language model.", provenance: "inferred", source: "it quizzes me" },
  { key: "BLK-004", label: "Planner", detail: "Schedules revision around exams.", provenance: "inferred", source: "plans my revision" },
];

export const ASSUMPTIONS: PerceptionItem[] = [
  { key: "ASM-001", label: "Notes are text-based PDFs", detail: "Handwritten or scanned notes would need text recognition, which adds a component and risk.", provenance: "uncertain", note: "Ask: will students upload scanned or handwritten notes?" },
  { key: "ASM-002", label: "Single-student use", detail: "No sharing between students in v1.", provenance: "inferred", source: "I upload my lecture notes" },
  { key: "ASM-003", label: "English-language notes", detail: "Question quality is checked for English only.", provenance: "inferred" },
];

/* ------------------------------------------------------------------ */
/* Architecture (ATLAS / NEXUS), shown at Checkpoint 3                 */
/* ------------------------------------------------------------------ */

export type ComponentKind = "frontend" | "backend_service" | "worker" | "ml_model" | "data_store" | "external_component";

export interface ArchComponent {
  key: string;
  name: string;
  kind: ComponentKind;
  responsibility: string;
  status: "proposed" | "confirmed" | "stale";
  provenance: Provenance;
  position: { x: number; y: number };
  interfaces: string[];
  technologies: string[];
  requirements: string[];
  risks: { key: string; text: string; score: number }[];
  evidence: { key: string; text: string }[];
  decision?: { key: string; text: string };
}

export const COMPONENTS: ArchComponent[] = [
  {
    key: "CMP-001", name: "Web client", kind: "frontend", status: "confirmed", provenance: "confirmed",
    responsibility: "Notes upload, quiz taking and the revision plan view.",
    position: { x: 0, y: 150 },
    interfaces: ["IFC-001 Study API (consumes)"],
    technologies: ["TEC-001 React framework"],
    requirements: ["FR-001 Upload notes", "FR-004 Take a quiz", "FR-007 View plan"],
    risks: [{ key: "RSK-006", text: "Quiz screen unusable on small phones", score: 6 }],
    evidence: [],
  },
  {
    key: "CMP-002", name: "Study API", kind: "backend_service", status: "proposed", provenance: "inferred",
    responsibility: "Accounts, notes, quizzes and plans; the single entry point for the client.",
    position: { x: 250, y: 150 },
    interfaces: ["IFC-001 Study API (provides)", "IFC-002 Job queue (publishes)"],
    technologies: ["TEC-002 Python web framework"],
    requirements: ["FR-001 Upload notes", "FR-005 Store results", "NFR-002 Response under 500 ms"],
    risks: [],
    evidence: [],
    decision: { key: "DEC-002", text: "Backend language: Python recommended over Node.js (team skill, ML libraries)" },
  },
  {
    key: "CMP-003", name: "Ingestion worker", kind: "worker", status: "proposed", provenance: "inferred",
    responsibility: "Extracts text and topics from uploaded PDFs in the background.",
    position: { x: 500, y: 20 },
    interfaces: ["IFC-002 Job queue (consumes)"],
    technologies: ["TEC-004 PDF text extraction library"],
    requirements: ["FR-002 Extract topics"],
    risks: [{ key: "RSK-002", text: "Scanned notes contain no extractable text (see ASM-001)", score: 16 }],
    evidence: [{ key: "EXC-014", text: "Library documentation: text extraction requires a text layer; scanned pages need OCR." }],
  },
  {
    key: "CMP-004", name: "Question generator", kind: "ml_model", status: "proposed", provenance: "inferred",
    responsibility: "Writes quiz questions and answer keys from extracted topics.",
    position: { x: 500, y: 250 },
    interfaces: ["IFC-002 Job queue (consumes)", "IFC-003 LLM provider (calls)"],
    technologies: ["TEC-005 Hosted open-weight LLM"],
    requirements: ["FR-003 Generate questions", "NFR-004 Questions faithful to the notes"],
    risks: [{ key: "RSK-001", text: "Generated questions contain errors not in the notes", score: 15 }],
    evidence: [{ key: "EXC-021", text: "Published evaluation: LLM-generated questions need answer-key checking against the source." }],
    decision: { key: "DEC-004", text: "Prompting with retrieved note passages (RAG) recommended over fine-tuning" },
  },
  {
    key: "CMP-005", name: "Revision planner", kind: "backend_service", status: "proposed", provenance: "user",
    responsibility: "Schedules topics across the days before each exam, weighted by mastery.",
    position: { x: 250, y: 340 },
    interfaces: ["IFC-001 Study API (internal module)"],
    technologies: ["TEC-002 Python web framework"],
    requirements: ["FR-006 Plan revision", "FR-008 Re-plan after a quiz"],
    risks: [],
    evidence: [],
  },
  {
    key: "DST-001", name: "Study database", kind: "data_store", status: "proposed", provenance: "inferred",
    responsibility: "Users, notes metadata, topics, questions, attempts, plans.",
    position: { x: 750, y: 150 },
    interfaces: [],
    technologies: ["TEC-003 Relational database"],
    requirements: ["FR-005 Store results"],
    risks: [],
    evidence: [],
  },
  {
    key: "CMP-006", name: "LLM provider", kind: "external_component", status: "proposed", provenance: "inferred",
    responsibility: "External inference service. Interface only; not designed by VISION.",
    position: { x: 750, y: 340 },
    interfaces: ["IFC-003 LLM provider (provides)"],
    technologies: [],
    requirements: [],
    risks: [{ key: "RSK-004", text: "Per-token cost exceeds the student budget at exam peaks", score: 9 }],
    evidence: [],
  },
];

export interface ArchEdge {
  key: string;
  from: string;
  to: string;
  kind: "dependency" | "dataflow";
  label: string;
}

export const ARCH_EDGES: ArchEdge[] = [
  { key: "DEP-001", from: "CMP-001", to: "CMP-002", kind: "dependency", label: "HTTPS" },
  { key: "DFL-001", from: "CMP-002", to: "CMP-003", kind: "dataflow", label: "upload job" },
  { key: "DFL-002", from: "CMP-003", to: "CMP-004", kind: "dataflow", label: "topics" },
  { key: "DEP-002", from: "CMP-004", to: "CMP-006", kind: "dependency", label: "inference" },
  { key: "DFL-003", from: "CMP-003", to: "DST-001", kind: "dataflow", label: "notes, topics" },
  { key: "DFL-004", from: "CMP-004", to: "DST-001", kind: "dataflow", label: "questions" },
  { key: "DEP-003", from: "CMP-002", to: "CMP-005", kind: "dependency", label: "module" },
  { key: "DFL-005", from: "CMP-002", to: "DST-001", kind: "dataflow", label: "attempts, plans" },
];

/* ------------------------------------------------------------------ */
/* Blueprint map: state of each of the 28 sections                      */
/* ------------------------------------------------------------------ */

export type SectionState = "filled" | "shallow" | "pending" | "stale";

export const SECTIONS: { n: number; title: string; part: string; state: SectionState }[] = [
  ["Project overview", "I"], ["Problem statement", "I"], ["Objectives & outcomes", "I"], ["Target users", "I"],
  ["Functional requirements", "I"], ["Non-functional requirements", "I"], ["Technical domain", "I"], ["Knowledge prerequisites", "I"],
  ["Existing solutions", "II"], ["Differentiation", "II"], ["Assumptions & constraints", "II"], ["Technical feasibility", "II"],
  ["System architecture", "III"], ["Components", "III"], ["Responsibilities", "III"], ["Dependency graph", "III"],
  ["Data flows", "III"], ["Technology evaluation", "III"], ["Database design", "III"], ["Interfaces", "III"],
  ["Infrastructure", "III"], ["Cost estimates", "IV"], ["Risk analysis", "IV"], ["Alternatives", "IV"],
  ["Enhancements", "V"], ["Roadmap", "V"], ["Testing strategy", "V"], ["Open questions", "V"],
].map(([title, part], i) => {
  const n = i + 1;
  const state: SectionState =
    n <= 12 ? (n === 10 ? "shallow" : "filled") : n <= 21 ? (n === 19 ? "stale" : "filled") : n === 22 || n === 23 ? "shallow" : "pending";
  return { n, title, part, state };
});
