// Workers inherit the reader environment and Node's preload arguments.
// Only the server thread needs to resolve settings and configure its environment.
const { isMainThread } = require("node:worker_threads");
if (isMainThread) require("../dist/scripts/reader-env.js");
