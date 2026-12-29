/**
 * Pipeline step 4: the boundary check (D6, Architecture 4.2).
 *
 * Initial rule set (D26): flags implementation output, i.e. complete source files, build or
 * deployment configuration, executable migrations and long blocks of language-specific code.
 * Design artefacts stay allowed: short illustrative snippets, pseudocode, interface tables,
 * conceptual schemas and formulas. P0-7 (boundary policy) replaces these rules once approved;
 * the Guard-tier classifier plugs in through `BoundaryClassifier`.
 */

export interface BoundaryFlag {
  rule: string;
  path: string;
  excerpt: string;
}

export type BoundaryClassifier = (text: string, path: string) => Promise<BoundaryFlag | null>;

const CODE_LANGS = new Set([
  "js", "javascript", "ts", "typescript", "tsx", "jsx", "py", "python", "java", "kotlin", "go", "rust", "rs",
  "c", "cpp", "c++", "cs", "csharp", "php", "ruby", "rb", "swift", "scala", "dart", "sql", "bash", "sh",
  "shell", "zsh", "powershell", "dockerfile", "yaml", "yml", "toml", "json", "hcl", "terraform", "makefile",
]);

/** Fenced blocks: a tagged code block of this many lines or more is implementation, not illustration. */
const MAX_TAGGED_FENCE_LINES = 15;
const MAX_ANY_FENCE_LINES = 40;
/** Unfenced text with this many code-shaped lines is a source file in disguise. */
const MAX_CODE_SHAPED_LINES = 10;

const RULES: { rule: string; test: (text: string) => string | null }[] = [
  {
    rule: "executable_migration",
    test: (t) => firstMatch(t, /\b(CREATE|ALTER|DROP)\s+(TABLE|INDEX|SCHEMA|DATABASE)\b[^;]*;/i) ?? firstMatch(t, /\bINSERT\s+INTO\s+\S+[^;]*VALUES[^;]*;/i),
  },
  {
    rule: "build_or_deploy_config",
    test: (t) =>
      (/^\s*FROM\s+[\w./-]+(:[\w.-]+)?\s*$/m.test(t) && /^\s*(RUN|COPY|CMD|ENTRYPOINT)\s/m.test(t) ? firstMatch(t, /^\s*FROM\s+.*$/m) : null) ??
      firstMatch(t, /"(scripts|dependencies|devDependencies)"\s*:\s*\{/) ??
      (/^\s*apiVersion:\s*\S+/m.test(t) && /^\s*kind:\s*(Deployment|Service|Pod|StatefulSet|Ingress|ConfigMap)\b/m.test(t)
        ? firstMatch(t, /^\s*kind:.*$/m)
        : null) ??
      firstMatch(t, /\bresource\s+"[a-z0-9_]+"\s+"[^"]+"\s*\{/) ??
      (/^\s*runs-on:\s*\S+/m.test(t) && /^\s*steps:\s*$/m.test(t) ? firstMatch(t, /^\s*runs-on:.*$/m) : null),
  },
  { rule: "script_file", test: (t) => firstMatch(t, /^#!\/\S+/m) },
  {
    rule: "long_code_block",
    test: (t) => {
      for (const m of t.matchAll(/```([\w+#-]*)[^\n]*\n([\s\S]*?)```/g)) {
        const lang = (m[1] ?? "").toLowerCase();
        const lines = m[2]!.split("\n").filter((l) => l.trim()).length;
        if ((CODE_LANGS.has(lang) && lines >= MAX_TAGGED_FENCE_LINES) || lines >= MAX_ANY_FENCE_LINES) {
          return `${lang || "untagged"} block of ${lines} lines`;
        }
      }
      return null;
    },
  },
  {
    rule: "source_file",
    test: (t) => {
      const outside = t.replace(/```[\s\S]*?```/g, "");
      const codeShaped = outside.split("\n").filter((l) => CODE_LINE.test(l)).length;
      return codeShaped >= MAX_CODE_SHAPED_LINES ? `${codeShaped} code-shaped lines` : null;
    },
  },
];

const CODE_LINE =
  /^\s*(import\s+[\w{*]|from\s+\S+\s+import\s|export\s+(default\s+)?(function|class|const)|(public|private|protected)\s+\w+.*[({]|def\s+\w+\(.*\)\s*:|class\s+\w+.*[:{]\s*$|(const|let|var)\s+\w+\s*=|function\s+\w+\s*\(|#include\s*<|package\s+[\w.]+;|}\s*(else|catch)?\s*\{?\s*$|.*\)\s*\{\s*$|.*;\s*$)/;

function firstMatch(text: string, re: RegExp): string | null {
  const m = re.exec(text);
  return m ? m[0].slice(0, 120) : null;
}

/** Checks every string inside a payload. Returns one flag per offending string. */
export function checkBoundary(payload: unknown, basePath = "payload"): BoundaryFlag[] {
  const flags: BoundaryFlag[] = [];
  const visit = (v: unknown, path: string) => {
    if (typeof v === "string") {
      for (const r of RULES) {
        const hit = r.test(v);
        if (hit) {
          flags.push({ rule: r.rule, path, excerpt: hit });
          return;
        }
      }
    } else if (Array.isArray(v)) v.forEach((x, i) => visit(x, `${path}[${i}]`));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) visit(x, `${path}.${k}`);
  };
  visit(payload, basePath);
  return flags;
}
