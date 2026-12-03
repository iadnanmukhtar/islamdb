import type { Request, Response } from "express";
import type { AccountProfile } from "../services/LocalAuth.js";
import express from "express";
import GoogleAuth from "../services/GoogleAuth.js";
import LocalAuth from "../services/LocalAuth.js";
import UserSettings from "../services/UserSettings.js";
import debugModule from "../../reader/services/Debug.js";
import userAvatar from "../services/UserAvatar.js";
import runtime from "../../../runtime.js";

/* jslint node:true, esversion:9 */

const debug = debugModule('hadithdb:Login');

const router = express.Router();

function sharedCookieDomain(req: Request) {
  try {
    const siteHost = new URL(runtime.settings.site.url).hostname.toLowerCase();
    const reqHost = (req.hostname || '').toLowerCase();
    if (!siteHost || siteHost === 'localhost' || !siteHost.includes('.'))
      return null;
    if (reqHost === siteHost || reqHost.endsWith(`.${siteHost}`))
      return `.${siteHost}`;
  } catch (err) {
    return null;
  }
  return null;
}

function clearAuthCookie(res: Response, req: Request, name: string) {
  res.clearCookie(name, { path: '/' });
  const domain = sharedCookieDomain(req);
  if (domain)
    res.clearCookie(name, { path: '/', domain });
}

function csrfError(req: Request) {
  const bodyToken = req.body && req.body.g_csrf_token;
  const cookieToken = req.cookies && req.cookies.g_csrf_token;
  if (!bodyToken)
    return 'g_csrf_token not found in request body';
  if (!cookieToken)
    return 'g_csrf_token not found in cookie';
  if (bodyToken !== cookieToken)
    return 'CSRF token mismatch';
  return null;
}

async function createLoginResponse(req: Request, res: Response, user: AccountProfile) {
  var adminUser = await UserSettings.ensureLoginUser(user);
  const avatar = await userAvatar.remember(user);
  user = { ...user, photo: avatar.photo };
  const loginUser = {
    uid: user.uid,
    provider: user.provider || 'google.com',
    name: user.name,
    email: user.email,
    photo: user.photo,
    admin: adminUser
  };
  const localToken = LocalAuth.signUser(loginUser);
  res.clearCookie('hadith_admin_session', { path: '/admin' });
  clearAuthCookie(res, req, 'admin');
  clearAuthCookie(res, req, 'adminUser');
  clearAuthCookie(res, req, 'adminChecked');
  if (adminUser) {
    debug(`Admin User ${user.email} logged in`);
  } else {
    clearAuthCookie(res, req, 'editMode');
  }
  res.status(200);
  res.end(JSON.stringify({
    status: 200,
    userId: user.uid,
    email: user.email,
    name: user.name,
    provider: user.provider || 'google.com',
    photo: user.photo,
    admin: adminUser,
    token: localToken,
    user: loginUser,
    refresh: true,
    message: 'User logged in'
  }));
}

router.get('/logout', async function (req, res) {
  clearAuthCookie(res, req, 'admin');
  clearAuthCookie(res, req, 'adminUser');
  clearAuthCookie(res, req, 'adminChecked');
  res.clearCookie('hadith_admin_session', { path: '/admin' });
  clearAuthCookie(res, req, 'userId');
  clearAuthCookie(res, req, 'editMode');
  clearAuthCookie(res, req, 'quranMushafBookmarkPage');
  res.status(200);
  res.end(JSON.stringify({
    status: 200,
    refresh: true,
    message: 'User logged out'
  }));
});

router.get('/session', async function (req, res) {
  let user = null;
  let admin = false;
  try {
    user = await GoogleAuth.verifyRequest(req);
    if (user)
      admin = user.admin === true || await UserSettings.isAdminUser(user.uid);
  } catch (err) {
    user = null;
    admin = false;
  }
  res.json({
    status: 200,
    loggedIn: Boolean(user),
    userId: user ? user.uid : null,
    admin,
    user: user ? {
      uid: user.uid,
      provider: user.provider,
      name: user.name,
      email: user.email,
      photo: user.photo,
      admin
    } : null
  });
});

router.post('/google', async function (req, res) {
  const csrfMessage = csrfError(req);
  if (csrfMessage) {
    res.status(400).json({ status: 400, message: csrfMessage });
    return;
  }

  const token = req.body && req.body.credential;
  if (!token) {
    res.status(401).json({ status: 401, message: 'Authentication required' });
    return;
  }

  let user;
  try {
    user = await GoogleAuth.verifyToken(token);
  } catch (err) {
    debug.error(`Google sign-in failed: ${err instanceof Error ? err.stack || err.message : String(err)}`);
    res.status(401).json({ status: 401, message: 'Invalid authentication token' });
    return;
  }

  await createLoginResponse(req, res, user);
});

router.get('/:userId', async function (req, res, next) {

  res.locals.req = req;
  res.locals.res = res;

  const requestedUserId = (req.params.userId || '').trim();
  let user;
  try {
    user = await GoogleAuth.verifyRequest(req);
  } catch (err) {
    debug.error(`Login verification failed: ${err instanceof Error ? err.stack || err.message : String(err)}`);
    res.status(401).json({ status: 401, message: 'Invalid authentication token' });
    return;
  }
  if (!user) {
    res.status(401).json({ status: 401, message: 'Authentication required' });
    return;
  }

  if (!user.email || (user.email.toLowerCase() !== requestedUserId.toLowerCase() && user.uid !== requestedUserId)) {
    res.status(403).json({ status: 403, message: 'Authenticated Google user does not match requested login user' });
    return;
  }

  await createLoginResponse(req, res, user);
  return;

});

export default router;
