import { randomUUID } from "node:crypto";
import { dbMeter, drain, type Db, type HandlerRegistry } from "@vision/core";
import { DEFAULT_TIERS, ModelGateway, type Transport } from "@vision/gateway";
import { genesisHandlers } from "@vision/genesis";

/** The engines this worker runs. Engines not built yet have no handler, so their jobs wait (D28). */
export function engineHandlers(db: Db, opts: { budgetUsd?: number; transport?: Transport } = {}): HandlerRegistry {
  const gw = new ModelGateway({ tiers: DEFAULT_TIERS, meter: dbMeter(db), budgetUsd: opts.budgetUsd ?? 1, transport: opts.transport });
  return { ...genesisHandlers(gw) };
}

/**
 * The engine worker loop (Architecture 3): runs queued jobs until the queue is empty, then
 * checks again every `idleMs`. Several workers can run at once; the queue is fair across projects.
 */
export async function runWorker(db: Db, handlers: HandlerRegistry, opts: { idleMs?: number; signal?: AbortSignal; log?: (m: string) => void } = {}) {
  const id = `worker-${randomUUID().slice(0, 8)}`;
  const log = opts.log ?? ((m: string) => console.log(`[${id}] ${m}`));
  log(`running ${Object.keys(handlers).length} engine tasks: ${Object.keys(handlers).join(", ")}`);
  while (!opts.signal?.aborted) {
    try {
      const n = await drain(db, id, handlers);
      if (n) log(`ran ${n} job${n > 1 ? "s" : ""}`);
    } catch (err) {
      log(`error: ${(err as Error).message}`);
    }
    await new Promise((r) => setTimeout(r, opts.idleMs ?? 1000));
  }
  log("stopped");
}
