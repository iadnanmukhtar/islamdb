import { app } from "./app.js";
import { pool } from "./db.js";
const port = Number(process.env.PORT || 3005);
const host = process.env.HOST || "127.0.0.1";
const server = app.listen(port, host, (error) => {
  if (error) throw error;
  console.log(`IslamDB API http://${host}:${port}/api/v1`);
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => server.close(() => void pool.end()));
