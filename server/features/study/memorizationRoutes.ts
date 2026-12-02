import { Router } from "express";
import { shared } from "../../shared.js";

const progress = shared("./routes/quranMemorization");
export const memorizationRoutes = Router();
// Both API mounts expose the same progress, scheduling and assessment operations.
memorizationRoutes.put("/pages/:page/state", progress);
memorizationRoutes.all(/^\/(ayahs|surahs|progress|onboarding|review|collections|fsrs)(?:\/|$)/i, progress);
memorizationRoutes.use((_req, res) => { res.sendStatus(404); });
