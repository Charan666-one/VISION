/**
 * Starts an engine worker:  DATABASE_URL=... npm run worker
 * Behind an HTTPS proxy, set NODE_USE_ENV_PROXY=1 so the model calls use it.
 */
import { createPool, migrate } from "@vision/core";
import { makeExport } from "@vision/holo/server";
import { engineHandlers, runWorker } from "./index";

const db = createPool();
const applied = await migrate(db);
if (applied.length) console.log(`applied migrations: ${applied.join(", ")}`);
const stop = new AbortController();
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => stop.abort());
await runWorker(db, engineHandlers(db, { budgetUsd: Number(process.env.VISION_BUDGET_USD ?? 1) }), { signal: stop.signal, exporter: makeExport });
await db.end();
