// Run from the root of the built candidate. Production selects its actual PM2
// interpreter and preload arguments, while both services bind only to loopback.
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { join, relative } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const root = process.cwd();
const children = [];
const processes = process.argv.includes("--pm2")
  ? JSON.parse(execFileSync("pm2", ["jlist"], {encoding:"utf8"}))
  : null;

async function start(name, directory, entry, args, extraEnv = {}) {
  let interpreter = process.execPath;
  if (processes) {
    const config = processes.find(p => p.name === name)?.pm2_env;
    if (!config || relative(config.pm_cwd, config.pm_exec_path) !== entry)
      throw Error(name + " has an unexpected PM2 entry point");
    interpreter = config.exec_interpreter;
    args = config.node_args || [];
  }
  const socket = createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = String(socket.address().port);
  await new Promise(resolve => socket.close(resolve));
  const child = spawn(interpreter, [...args, entry], {
    cwd:join(root,directory), stdio:["ignore","ignore","inherit"], env:{
      ...process.env, ...extraEnv, ISLAMDB_PREFLIGHT:"1", NODE_ENV:"production",
      PORT:port, NITRO_PORT:port, HOST:"127.0.0.1", NITRO_HOST:"127.0.0.1",
    },
  });
  const closed = new Promise(resolve => child.once("close", resolve));
  let error;
  child.once("error", cause => { error = cause; });
  children.push({child,closed});
  return {name,origin:"http://127.0.0.1:"+port, check() {
    if (error) throw error;
    if (child.exitCode !== null || child.signalCode) throw Error(name+" exited before readiness");
  }};
}
async function ready(service, path, matches) {
  const deadline = Date.now()+30_000;
  while (Date.now()<deadline) {
    service.check();
    try {
      const response = await fetch(service.origin+path,{redirect:"manual",signal:AbortSignal.timeout(2000)});
      if (response.status===200 && matches(await response.text())) return;
    } catch {}
    await delay(150);
  }
  throw Error(service.name+" failed readiness at "+path);
}
async function stop({child,closed}) {
  child.kill();
  const timer = setTimeout(() => child.kill("SIGKILL"), 2000);
  try { await closed; } finally { clearTimeout(timer); }
}

const health = text => JSON.parse(text).service === "IslamDB";
try {
  const api = await start("islamdb-api", ".", "dist/server/main.js", []);
  await ready(api, "/api/v1/health", health);
  const reader = await start("islamdb-reader", "client", ".output/server/index.mjs",
    ["-r", "../scripts/reader-env.cjs"], {ISLAMDB_API_ORIGIN:api.origin});
  await ready(reader, "/about", html => /<html\b/i.test(html));
  await ready(reader, "/api/v1/health", health);
  api.check();
  reader.check();
  console.log("Staged API, reader and reader-to-API health checks passed.");
} finally {
  await Promise.all(children.reverse().map(stop));
}
