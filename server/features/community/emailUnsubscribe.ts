import { Router } from "express";
import { shared } from "../../shared.js";
import { HttpError } from "../../db.js";

export const emailUnsubscribe = Router();
const preferences = shared("./lib/NotificationPreferences");
const community = shared("./lib/Community");
for (const method of ["get", "post"] as const) {
  emailUnsubscribe[method]("/community/email-unsubscribe/:token/:category", async (req, res) => {
    const { token, category } = req.params;
    if (method === "post") await preferences.unsubscribe(token, category);
    else await preferences.tokenRow(token, category);
    res.json({ category: preferences.categories[category] });
  });
  emailUnsubscribe[method]("/community/unsubscribe/:token", async (req, res) => {
    const { token } = req.params;
    if (!/^[a-f0-9]{64}$/.test(token)) throw new HttpError(400, "Invalid unsubscribe link.");
    if (method === "post") await community.unsubscribe(token);
    res.json({ category: null });
  });
}
