import { randomUUID } from "node:crypto";
import { auditHandlers, dbMeter, drain, type Db, type HandlerRegistry } from "@vision/core";
import { DEFAULT_TIERS, ModelGateway, type Transport } from "@vision/gateway";
import { cognitoHandlers } from "@vision/cognito";
import { genesisHandlers } from "@vision/genesis";
import { oracleHandlers } from "@vision/oracle";
import { quantumHandlers } from "@vision/quantum";
import { veritasHandlers } from "@vision/veritas";
import { atlasHandlers } from "@vision/atlas";
import { nexusHandlers } from "@vision/nexus";
import { evolveHandlers } from "@vision/evolve";
import type { Fetcher } from "@vision/research";
import { drainExports, holoHandlers, type Exporter } from "@vision/holo/store";

/** The engines this worker runs. Engines not built yet have no handler, so their jobs wait (D28). */
export function engineHandlers(db: Db, opts: { budgetUsd?: number; transport?: Transport; fetcher?: Fetcher; perCategory?: number } = {}): HandlerRegistry {
  const gw = new ModelGateway({ tiers: DEFAULT_TIERS, meter: dbMeter(db), budgetUsd: opts.budgetUsd ?? 1, transport: opts.transport });
  const fetcher: Fetcher = opts.fetcher ?? ((url, init) => fetch(url, init));
  return { ...genesisHandlers(gw), ...cognitoHandlers(gw), ...oracleHandlers(gw, { fetcher, perCategory: opts.perCategory }), ...veritasHandlers(gw), ...quantumHandlers(gw), ...atlasHandlers(gw), ...nexusHandlers(gw), ...evolveHandlers(gw), ...auditHandlers(), ...holoHandlers() };
}

/** Every task this worker can run ("ENGINE.task"). A queued job whose task is not listed waits (D28). */
export const BUILT_TASKS: readonly string[] = Object.keys(engineHandlers(null as unknown as Db)).sort();

/** The engines with handlers in this version; the web app says so for stages whose engines are missing. */
export const BUILT_ENGINES = ["GENESIS", "COGNITO", "ORACLE", "VERITAS", "QUANTUM", "ATLAS", "NEXUS", "EVOLVE", "HOLO"] as const;

/**
 * The engine worker loop (Architecture 3): runs queued jobs until the queue is empty, then
 * checks again every `idleMs`. Several workers can run at once; the queue is fair across projects.
 */
export async function runWorker(db: Db, handlers: HandlerRegistry, opts: { idleMs?: number; signal?: AbortSignal; log?: (m: string) => void; exporter?: Exporter } = {}) {
  const id = `worker-${randomUUID().slice(0, 8)}`;
  const log = opts.log ?? ((m: string) => console.log(`[${id}] ${m}`));
  log(`running ${Object.keys(handlers).length} engine tasks: ${Object.keys(handlers).join(", ")}`);
  while (!opts.signal?.aborted) {
    try {
      const n = await drain(db, id, handlers);
      if (n) log(`ran ${n} job${n > 1 ? "s" : ""}`);
      // Files the user asked for (PDF, DOCX, Markdown) are made between engine jobs (D38). The
      // exporter needs Chromium, so it is passed in by the worker process, not bundled by the web app.
      if (opts.exporter) {
        const e = await drainExports(db, opts.exporter);
        if (e) log(`made ${e} export${e > 1 ? "s" : ""}`);
      }
    } catch (err) {
      log(`error: ${(err as Error).message}`);
    }
    await new Promise((r) => setTimeout(r, opts.idleMs ?? 1000));
  }
  log("stopped");
}
