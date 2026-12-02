import { startPublicationNotifications, stopPublicationNotifications } from "./features/seo/publications.js";
import { app } from "./app.js";
import { pool } from "./db.js";
const port = Number(process.env.PORT || 3005);
const host = process.env.HOST || "127.0.0.1";
const server = app.listen(port, host, (error) => {
  if (error) throw error;
  startPublicationNotifications();
  console.log(`IslamDB API http://${host}:${port}/api/v1`);
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => { stopPublicationNotifications(); server.close(() => void pool.end()); });
