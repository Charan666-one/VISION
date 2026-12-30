// Starts the web app and one engine worker together: npm run dev
import { spawn } from "node:child_process";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set. Start PostgreSQL (docker compose up -d) and set it, for example:");
  console.error("  DATABASE_URL=postgres://vision:vision@localhost:5432/vision npm run dev");
  process.exit(2);
}
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: process.env.NEXT_TELEMETRY_DISABLED ?? "1", NODE_USE_ENV_PROXY: process.env.NODE_USE_ENV_PROXY ?? (process.env.HTTPS_PROXY ? "1" : undefined) };
const children = [
  spawn("npm", ["run", "worker"], { stdio: "inherit", env }),
  spawn("npm", ["run", "web"], { stdio: "inherit", env }),
];
const stop = () => children.forEach((c) => c.kill("SIGTERM"));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const c of children) c.on("exit", (code) => { if (code) stop(); });
