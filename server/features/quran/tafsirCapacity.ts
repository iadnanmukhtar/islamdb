import { HttpError, settings } from "../../db.js";

// One page can issue several queries concurrently. Bound first visits before
// they enter the shared MySQL queue. Cache hits do not acquire a slot.
const limit = Math.max(1, Math.floor(settings.mysql.connectionLimit / 2));
const waiting = new Set<() => void>();
let active = 0;

export async function buildTafsirPage<T>(build: () => Promise<T>): Promise<T> {
  if (active < limit) {
    active++;
  } else {
    const busy = () => new HttpError(503, "Tafsir page builders busy");
    if (waiting.size >= limit * 4) throw busy();
    await new Promise<void>((resolve, reject) => {
      const resume = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        waiting.delete(resume);
        reject(busy());
      }, 3000);
      waiting.add(resume);
    });
  }
  try {
    return await build();
  } finally {
    const next = waiting.values().next().value;
    if (next) {
      waiting.delete(next);
      next();
    } else {
      active--;
    }
  }
}
