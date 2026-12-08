import type { RequestHandler } from "express";
import { prefix } from "../sessionStore.js";
import GoogleAuth from "../services/GoogleAuth.js";

export function requireAccount(message: string): RequestHandler {
  return async (req, res, next) => {
    try {
      req.user = await GoogleAuth.verifyRequest(req);
    } catch (error) {
      // A failed session-store lookup is a service failure, not a rejected credential.
      if (GoogleAuth.getBearerToken(req)?.startsWith(prefix)) return next(error);
      return res.status(401).json({ error: message });
    }
    if (!req.user) return res.status(401).json({ error: message });
    next();
  };
}
