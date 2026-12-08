import { prefix, sessionUser } from "../sessionStore.js";
import type { Request } from "express";
import LocalAuth, { type AccountProfile } from "./LocalAuth.js";
import googleAuthLibrary from "google-auth-library";
import runtime from "../../../runtime.js";

/* jslint node:true, esversion:9 */

const { OAuth2Client } = googleAuthLibrary;

const client = new OAuth2Client();

function getClientId() {
  const settings = runtime.settings || {};
  const google = settings.google || {};
  return google.clientId || google.client_id || '';
}

function getBearerToken(req: Request) {
  const authHeader = req.headers.authorization || '';
  return authHeader.startsWith('Bearer ') ? authHeader.replace('Bearer ', '') : null;
}

async function verifyToken(token: string): Promise<AccountProfile> {
  const clientId = getClientId();
  if (!clientId) throw new Error('Google client id is not configured.');
  const ticket = await client.verifyIdToken({
    idToken: token,
    audience: clientId
  });
  const payload = ticket.getPayload();
  if (!payload || !payload.sub) throw new Error('Invalid Google token payload.');
  return {
    uid: payload.sub,
    provider: 'google.com',
    email: payload.email || null,
    name: payload.name || payload.email || 'User',
    photo: payload.picture || null
  };
}

async function verifyRequest(req: Request, _options?: { allowSession?: boolean }): Promise<AccountProfile | null> {
  const token = getBearerToken(req);
  if (token) {
    if (token.startsWith(prefix)) return sessionUser(token);
    if (LocalAuth.isLocalToken(token)) {
      const user: AccountProfile | null = LocalAuth.verifyToken(token);
      // Legacy tokens establish identity. Privileged operations resolve current membership.
      if (user) delete user.admin;
      return user;
    }
    return verifyToken(token);
  }
  return null;
}

export default {
  getBearerToken,
  getClientId,
  verifyRequest,
  verifyToken
};
