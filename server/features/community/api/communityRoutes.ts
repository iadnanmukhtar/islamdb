import express from "express";
import rateLimit from "express-rate-limit";
import GoogleAuth from "../../account/services/GoogleAuth.js";
import Community from "../services/Community.js";
import EmailPreferences from "../services/NotificationPreferences.js";
import Alerts from "../services/CommunityAlerts.js";
import Interactions from "../services/CommunityInteractions.js";
import Media from "../services/CommunityMedia.js";
import httpErrors from "http-errors";
import communitySourcePreview from "../services/CommunitySourcePreview.js";
import blogFeed from "../services/BlogFeed.js";
import communityVisibility from "../services/CommunityVisibility.js";
import notebookDrive from "../../notebook/services/NotebookDrive.js";
import communityProfilePhoto from "../services/CommunityProfilePhoto.js";

const router = express.Router();
const api = express.Router();

const writeLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 100, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: req => req.user!.uid, message: { error: 'Too many changes. Please try again shortly.' } });
api.use((req, res, next) => { res.set('Cache-Control', 'private, no-store'); res.set('X-Robots-Tag', 'noindex'); next(); });
function isRead(req: express.Request) { return req.method === 'GET' || req.method === 'HEAD'; }
api.use(async (req, res, next) => {
  try {
    req.user = await GoogleAuth.verifyRequest(req);
    if (!isRead(req) && !req.user) return res.status(401).json({ error: 'Please sign in to participate.' });
    next();
  } catch (_) {
    // An expired session must not block public reading; private GET handlers still enforce ownership.
    if (isRead(req)) { req.user = null; return next(); }
    res.status(401).json({ error: 'Please sign in again.' });
  }
});
api.use((req, res, next) => isRead(req) ? next() : writeLimit(req, res, next));
function signed(req: express.Request) { if (!req.user) throw httpErrors(401, 'Please sign in.'); return req.user; }
api.get('/me', async (req, res) => {
  const author = await Community.authorFor(signed(req));
  const isAdmin = await Community.admin(req.user);
  res.json({ author: await Community.profile(author.handle, req.user), moderationEnabled: Community.moderationEnabled(), moderator: Community.moderationEnabled() && (isAdmin || Community.moderator(req.user)), admin: isAdmin, subscriptions: await Community.subscriptions(signed(req)) });
});

api.get('/email-preferences', async (req,res) => res.json({preferences:await EmailPreferences.get(signed(req))}));
api.put('/email-preferences', async (req,res) => res.json({preferences:await EmailPreferences.save(signed(req), req.body.preferences)}));

api.get('/alerts', async (req, res) => res.json(await Alerts.unread(signed(req))));
api.put('/alerts/read', async (req, res) => res.json(await Alerts.markRead(signed(req), req.body.through)));
api.get('/me/followers', async (req, res) => res.json(await Community.followers(signed(req), Number(req.query.offset || 0))));
api.get('/profile/handle-availability', async (req, res) => res.json(await Community.handleAvailability(signed(req), req.query.handle)));
api.put('/profile', async (req, res) => res.json({ author: await Community.saveProfile(signed(req), req.body) }));
api.put('/likes/:source/:id', async (req, res) => res.json(await Community.like(signed(req), req.params.source, req.params.id, req.body.liked)));

api.post('/media', express.raw({type:()=>true,limit:'5mb'}), async(req,res)=>res.status(201).json(await Media.upload(signed(req),req.body)));
// Older cached cards may still request the retired generated artwork URL.
api.get(['/source-preview-image','/link-preview-image'], (req,res)=>{
  const data=communitySourcePreview.preview(String(req.query.url || ''));
  if(!data)return res.status(404).end();
  res.redirect(data.image);
});
api.get('/link-preview',async(req,res)=>res.json(await Media.preview(String(req.query.url || ""))));
api.post('/link-preview',async(req,res)=>res.json(await Media.preview(req.body.url,true)));
api.put('/votes/:source/:id', async (req,res)=>res.json(await Interactions.vote(signed(req),req.params.source,req.params.id,req.body.direction)));
api.put('/reposts/:source/:id', async (req,res)=>res.json(await Interactions.repost(signed(req),req.params.source,req.params.id,req.body.reposted)));
api.get('/discussion/:source/:id', async (req,res)=>res.json(await Interactions.discussion(req.params.source,req.params.id,req.user,Number(req.query.offset || 0))));
api.post('/discussion/:source/:id', async (req,res)=>res.status(201).json(await Interactions.reply(signed(req),req.params.source,req.params.id,req.body)));
api.get('/contributors', async (req, res) => res.json({contributors:await Community.contributors(req.user)}));
api.get('/authors', async (req, res) => res.json(await Community.searchAuthors(String(req.query.q || ''))));
api.get('/blog-feed-state', async(req,res)=>{
  const ids=String(req.query.ids || '').split(',').map(Number);
  if(!ids.length || ids.length>50 || ids.some(id=>!Number.isSafeInteger(id)||id<1))throw httpErrors(400,'Invalid posts.');
  res.json({items:await blogFeed.states([...new Set(ids)],req.user)});
});
api.put('/visibility/:source/:id', async (req,res)=>res.json(await communityVisibility.set(signed(req),req.params.source,req.params.id,req.body.hidden)));
api.get('/feed', async (req, res) => res.json(await Community.feed(req.query, req.user)));
api.get('/authors/:handle', async (req, res) => res.json({author:await Community.profile(req.params.handle, signed(req))}));
api.get('/authors/:handle/relationship', async (req, res) => res.json(await Community.relationship(signed(req), req.params.handle)));
api.put('/authors/:handle/follow', async (req, res) => {
  if (typeof req.body.following !== 'boolean' || (req.body.email !== undefined && typeof req.body.email !== 'boolean')) return res.status(400).json({ error: 'Choose following and email preferences.' });
  res.json(await Community.follow(signed(req), req.params.handle, req.body.following, req.body.email));
});
api.post('/preview', async (req, res) => res.json({...await Media.prepare(req.body.markdown, req.body.kind), title: Community.displayTitle('', Community.content(req.body.markdown).html, 'article')}));
api.get('/notebook-copy', async (req, res) => {
  const user = signed(req);
  const note = await notebookDrive.get(user.uid, req.query.source);
  if (!note) return res.status(404).json({ error: 'Note not found.' });
  const rendered = Community.content(note.markdown);
  // Copy only the body, preserving Markdown and bilingual layouts. Public rendering strips private destinations.
  const markdown = rendered.markdown.replace(/\[\[([^\]\n|]+)(?:\|([^\]\n]*))?\]\]/g, (_match: string, _target: string, label: string) => label || 'Private note');
  res.json({ title: note.title || '', markdown, tags: (note.tags || []).join(', ') });
});
api.put('/posts/:id/blog',async(req,res)=>res.json(await Community.markBlog(signed(req),req.params.id,req.body.enabled)));
api.post('/posts', async (req, res) => res.status(201).json({ post: await Community.savePost(signed(req), req.body) }));
api.get('/posts/:id', async (req, res) => {
  const editing = req.query.edit === '1';
  res.json({ post: await Community.post(req.params.id, editing ? signed(req) : req.user, editing) });
});
api.delete('/posts/:id', async(req,res)=>{await Community.deletePost(signed(req),req.params.id,req.body.version);res.json({deleted:true});});
api.put('/posts/:id', async (req, res) => res.json({ post: await Community.savePost(signed(req), req.body, req.params.id) }));
api.get('/posts/:id/comments', async (req, res) => res.json({ comments: await Community.comments(req.params.id, req.user) }));
api.post('/posts/:id/comments', async (req, res) => res.status(201).json({ comments: await Community.addComment(signed(req), req.params.id, req.body) }));
api.delete('/comments/:id', async (req, res) => { await Community.deleteComment(signed(req), req.params.id); res.json({ deleted: true }); });
api.post('/posts/:id/report', async (req, res) => { await Community.report(signed(req), req.params.id, req.body); res.json({ reported: true }); });
api.get('/moderation', async (req, res) => res.json(await Community.moderation(signed(req))));
api.post('/posts/:id/moderation', async (req, res) => { await Community.moderate(signed(req), req.params.id, req.body); res.json({ saved: true }); });
const handleError: express.ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (!err.status || err.status >= 500) console.error('Community request failed:', err.code || err.message);
  res.status(err.status || 500).json({ error: err.status && err.status < 500 ? err.message : 'Community is temporarily unavailable. Please try again.' });
};
api.use(handleError);
router.get('/profile-photo/:handle/:hash', async (req, res) => {
  const data = await communityProfilePhoto.image(req.params.handle, req.params.hash);
  res.set({'Content-Type':'image/png','Cache-Control':'private, no-cache','X-Content-Type-Options':'nosniff'});
  res.send(data);
});
router.get('/media/:id',async(req,res)=>{
  let user=null;try{user=await GoogleAuth.verifyRequest(req);}catch{}
  const image=await Media.image(req.params.id,user,(etag: string)=>{
    res.set('ETag',etag);
    return req.fresh;
  });
  res.set({'Cache-Control':image.cacheable?'public, no-cache':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'"});
  if(!("data" in image))return res.status(304).end();
  res.type(image.mime);
  res.send(image.data);
});
export default { pages: router, api };
