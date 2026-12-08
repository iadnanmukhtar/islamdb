import type { RequestHandler } from "express";
import { requireAccount } from "./requireAccount.js";
import GoogleAuth from "../services/GoogleAuth.js";
import { prefix } from "../sessionStore.js";
import UserSettings from "../services/UserSettings.js";

const resolveAdmin: RequestHandler = async (req, _res, next) => {
  const user = req.user!;
  if (!GoogleAuth.getBearerToken(req)?.startsWith(prefix))
    req.user = { ...user, admin: await UserSettings.isAdminUser(user.uid) };
  next();
};

export const requireUser = [requireAccount("Authentication required."), resolveAdmin];
