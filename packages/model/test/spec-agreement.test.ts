import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ENTITY_TYPES, REGISTRY, SECTION_OWNERS, typeByPrefix, writesOf } from "../src";

/**
 * These tests read the approved documents and check that the code agrees with them,
 * so the registry cannot drift from the Project Model Spec or the Engine Contracts.
 */
const docs = join(import.meta.dirname, "../../../docs");
const spec = readFileSync(join(docs, "PROJECT_MODEL_SPEC.md"), "utf8");
const contracts = readFileSync(join(docs, "ENGINE_CONTRACTS.md"), "utf8");

/** Catalogue rows: | **Name** | PREFIX | Writer | Card. | payload fields | */
function catalogue(): { name: string; prefix: string; fields: string[] }[] {
  const rows: { name: string; prefix: string; fields: string[] }[] = [];
  for (const line of spec.split("\n")) {
    const m = /^\| \*\*([A-Za-z]+)\*\* \| ([A-Z]{2,4}) \| [^|]* \| [^|]* \| (.*)\|\s*$/.exec(line);
    if (!m) continue;
    const fields = [...m[3]!.matchAll(/`([a-z_]+):/g)].map((x) => x[1]!);
    rows.push({ name: m[1]!, prefix: m[2]!, fields });
  }
  return rows;
}

describe("registry agrees with the Project Model Spec", () => {
  const rows = catalogue();

  it("has exactly the 55 entity types in the catalogue", () => {
    expect(rows.length).toBe(55);
    expect(new Set(rows.map((r) => r.name))).toEqual(new Set(ENTITY_TYPES));
  });

  it("uses the spec's key prefixes, all unique", () => {
    for (const r of rows) expect(REGISTRY[r.name as keyof typeof REGISTRY].prefix).toBe(r.prefix);
    expect(new Set(ENTITY_TYPES.map((t) => REGISTRY[t].prefix)).size).toBe(55);
    expect(typeByPrefix("FR")).toBe("FunctionalRequirement");
  });

  it("defines payload fields exactly as the spec lists them, for every implemented type", () => {
    for (const r of rows) {
      const schema = REGISTRY[r.name as keyof typeof REGISTRY].payload as unknown as { shape?: object } | null;
      if (!schema) continue;
      expect(Object.keys(schema.shape!).sort(), r.name).toEqual([...new Set(r.fields)].sort());
    }
  });
});

describe("ownership agrees with Engine Contracts 2.3", () => {
  /** Rows: | PREFIXES | Creates | Other field owners | */
  const matrix = contracts
    .slice(contracts.indexOf("### 2.3"), contracts.indexOf("## 3. GENESIS"))
    .split("\n")
    .filter((l) => /^\| [A-Z]/.test(l) && !l.startsWith("| Type"))
    .map((l) => l.split("|").map((c) => c.trim()));

  it("covers every type exactly once", () => {
    const prefixes = matrix.flatMap((c) => c[1]!.split(",").map((p) => p.trim()));
    expect(prefixes.sort()).toEqual(ENTITY_TYPES.map((t) => REGISTRY[t].prefix).sort());
  });

  it("names the same field owners", () => {
    for (const c of matrix) {
      const owners = c[3]!;
      if (owners === "—") continue;
      for (const prefix of c[1]!.split(",").map((p) => p.trim())) {
        const info = REGISTRY[typeByPrefix(prefix)!];
        // "CORE: SRC `credibility_tier`" applies to SRC only.
        const named = [...owners.matchAll(/(?:\b([A-Z]{2,4}) )?`([a-z_]+)`/g)]
          .filter((m) => !m[1] || m[1] === prefix)
          .map((m) => m[2]!);
        const registered = [...Object.keys(info.ownership.fields), ...info.ownership.derived];
        for (const f of named) expect(registered, `${prefix}.${f}`).toContain(f);
      }
    }
  });

  it("gives GENESIS exactly the types its page lists", () => {
    expect(writesOf("GENESIS").map((t) => REGISTRY[t].prefix).sort()).toEqual(
      ["PRB", "OBJ", "OUT", "PER", "FR", "NFR", "CON", "SIN", "PRC", "SOUT", "FEAT", "BLK", "CTX", "ASM", "OQ", "NAR"].sort(),
    );
  });

  it("gives every section 1–28 an owner, with §1 GENESIS (E10) and §28 CORE", () => {
    for (let s = 1; s <= 28; s++) expect(SECTION_OWNERS[s]).toBeTruthy();
    expect(SECTION_OWNERS[1]).toBe("GENESIS");
    expect(SECTION_OWNERS[28]).toBe("CORE");
  });
});
