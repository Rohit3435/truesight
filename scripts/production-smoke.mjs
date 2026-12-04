// Exercises the real production build without changing cloud data or collecting profiles.
import { spawn } from "node:child_process";
import { once } from "node:events";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", "3001", "--hostname", "127.0.0.1"], { env: { ...process.env, NODE_ENV: "production", ENABLE_DEV_GUEST_MODE: "true" }, stdio: "ignore", windowsHide: true });
const base = "http://127.0.0.1:3001";
const results = [];
try {
  let ready = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    try { ready = (await fetch(base)).ok; } catch { /* server startup */ }
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  if (!ready) throw new Error("Production server did not start.");
  const config = await (await fetch(base + "/api/dev/guest/config")).json();
  if (config.enabled !== false) throw new Error("Production guest mode was enabled.");
  results.push({ check: "production-guest-config", status: "PASS" });
  for (const path of ["/api/dev/guest/social", "/api/dev/guest/social/status", "/api/dev/guest/resume"]) {
    const response = await fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (response.status !== 404) throw new Error(path + " did not deny guest access.");
    results.push({ check: path, status: response.status });
  }
  for (const path of ["/api/social", "/api/social/status", "/api/resume"]) {
    const response = await fetch(base + path, { method: "POST" });
    if (response.status !== 401) throw new Error(path + " did not require authentication.");
    results.push({ check: path, status: response.status });
  }
  const history = await fetch(base + "/api/scans");
  if (history.status !== 401) throw new Error("History did not require authentication.");
  const home = await (await fetch(base)).text();
  if (home.includes("Development Guest Mode")) throw new Error("Development banner leaked into production.");
  results.push({ check: "production-home-and-history", status: "PASS" });
  console.log(JSON.stringify(results, null, 2));
} finally {
  server.kill();
  await Promise.race([once(server, "exit"), new Promise(resolve => setTimeout(resolve, 3000))]);
}
