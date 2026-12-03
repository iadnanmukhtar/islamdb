import Items from "../services/ContentItems.js";
import Auth from "../../account/services/GoogleAuth.js";
import contentActionMarkup from "../services/ContentActionMarkup.js";
import express from "express";

const router = express.Router();

router.use((req,res,next) => { res.set('Cache-Control','private, no-store'); next(); });
router.get('/actions', async(req,res) => {
  const item = await Items.resolve(typeof req.query.key === "string" ? req.query.key : "");
  if (req.query.view === 'metadata') return res.json({item});
  res.json({item, html:contentActionMarkup({...item,url:Items.url(item,req)})});
});
router.use(async(req,res,next) => {
  req.user = await Auth.verifyRequest(req,{allowSession:true});
  if (!req.user) return res.status(401).json({error:'Please sign in to use bookmarks.'});
  next();
});
router.get('/bookmarks',async(req,res) => res.json({items:await Items.bookmarks(req.user!.uid)}));
router.delete('/bookmarks',async(req,res)=>{await Items.clearBookmarks(req.user!.uid);res.json({saved:true});});
router.put('/:id/bookmark',async(req,res) => {await Items.bookmark(req.user!.uid,Number(req.params.id),req.body.enabled);res.json({saved:true});});
const handleError: express.ErrorRequestHandler = (err,req,res,next) => { if(res.headersSent)return next(err);res.status(err.status||500).json({error:err.status&&err.status<500?err.message:'Unable to load item actions.'}); };
router.use(handleError);
export default router;
