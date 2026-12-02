// Standalone Nitro servers can also receive the API origin directly from their supervisor.
export function apiOrigin() {
  return process.env.ISLAMDB_API_ORIGIN || "http://127.0.0.1:3005";
}
