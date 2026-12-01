import { initialize } from "../server/features/study/studyGateway.js";
import { shared } from "../server/shared.js";
import { pool } from "../server/db.js";
try {
  await initialize();
  console.log(await shared("./lib/ActivityPubWorker").run());
} finally {
  await pool.end();
}
