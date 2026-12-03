import notificationPreferences from "./services/NotificationPreferences.js";
import communityModule from "./services/Community.js";
import { Router } from "express";
import { HttpError } from "../../db.js";

export const emailUnsubscribe = Router();
const preferences = notificationPreferences;
const community = communityModule;
for (const method of ["get", "post"] as const) {
  emailUnsubscribe[method]("/community/email-unsubscribe/:token/:category", async (req, res) => {
    const { token, category } = req.params;
    if (method === "post") await preferences.unsubscribe(token, category);
    else await preferences.tokenRow(token, category);
    res.json({ category: preferences.categories[category as keyof typeof preferences.categories] });
  });
  emailUnsubscribe[method]("/community/unsubscribe/:token", async (req, res) => {
    const { token } = req.params;
    if (!/^[a-f0-9]{64}$/.test(token)) throw new HttpError(400, "Invalid unsubscribe link.");
    if (method === "post") await community.unsubscribe(token);
    res.json({ category: null });
  });
}
