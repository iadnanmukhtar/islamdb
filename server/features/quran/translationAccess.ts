import type { RequestHandler } from "express";
import { restrictedTranslation, translationCollection } from "../../../shared/quran-translation.js";
import { queryRequest } from "../../slowQuery.js";
import googleAuth from "../account/services/GoogleAuth.js";

export const memberTranslations = () => !!queryRequest.getStore()?.memberTranslations;
export const visibleTranslation = (alias: string) => !restrictedTranslation(alias) || memberTranslations();

// Some publication descriptions link to other editions. Keep source data intact.
export function publicDescription(description: string | null) {
  return description?.replace(", [Yusuf Ali](/quran/tafsir/yusuf-ali), or [The Clear Quran](/quran/en-khattab)",
    " or [Yusuf Ali](/quran/tafsir/yusuf-ali)") ?? description;
}

export const translationAccess: RequestHandler = async (req, res, next) => {
  const path = decodeURIComponent(req.path);
  const direct = path.split(/[/:]/).some(restrictedTranslation)
    || restrictedTranslation(String(req.query.work ?? ""));
  if (!direct && !translationCollection(path)) return next();
  res.vary("Authorization");
  const user = await googleAuth.verifyRequest(req).catch(() => null);
  if (direct && !user) return res.status(404).json({error: "Book not found"});
  const context = queryRequest.getStore();
  if (user && context) context.memberTranslations = true;
  next();
};
