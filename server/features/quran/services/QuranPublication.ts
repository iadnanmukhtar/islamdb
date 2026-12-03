import express from "express";
import { gunzip } from "node:zlib";
import { promisify } from "node:util";
import { edition, editionObject } from "../editionStore.js";

const decompress = promisify(gunzip);

const router = express.Router();
router.get('/editions/:book', async (req, res, next) => {
	try {
		const row = await edition(req.params.book);
		res.set('Cache-Control', 'no-cache');
		if (!row) return res.sendStatus(404);
		res.type('json').send(row.manifest);
	} catch (error) { next(error); }
});
router.get(/^\/files\/([0-9a-f]{64})$/, async (req, res, next) => {
	try {
		const row = await editionObject(req.params[0]);
		if (!row) return res.sendStatus(404);
		res.type('json').vary('Accept-Encoding').set('ETag', 'W/"' + req.params[0] + '"').set('Cache-Control', 'public, max-age=31536000, immutable');
		if (req.acceptsEncodings('gzip')) res.set('Content-Encoding', 'gzip').send(row.encoded);
		else res.send(await decompress(row.encoded));
	} catch (error) { next(error); }
});
export default { router };
