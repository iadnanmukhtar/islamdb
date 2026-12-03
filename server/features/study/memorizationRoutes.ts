import quranMemorizationRoutes from "../quran/api/quranMemorizationRoutes.js";
import { Router } from "express";

const progress = quranMemorizationRoutes;
export const memorizationRoutes = Router();
// Both API mounts expose the same progress, scheduling and assessment operations.
memorizationRoutes.put("/pages/:page/state", progress);
memorizationRoutes.all(/^\/(ayahs|surahs|progress|onboarding|review|collections|fsrs)(?:\/|$)/i, progress);
memorizationRoutes.use((_req, res) => { res.sendStatus(404); });
