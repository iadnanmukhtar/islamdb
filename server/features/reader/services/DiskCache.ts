import fs from "fs/promises";
import fsSync from "fs";
import path from "path";
import zlib from "zlib";
import { Database } from "@appthreat/sqlite3";
import util from "util";
import {trimToEmpty} from "./text.js";
import {settings} from "../../../../scripts/config.js";
import debugModule from "./Debug.js";
import runtime from "../../../runtime.js";
const debug = debugModule("hadithdb:Utils");
interface CacheIndex {
  runAsync(statement:string, params?:(string|number)[]):Promise<void>;
  allAsync(statement:string, params?:(string|number)[]):Promise<{filename:string;size_bytes:number;name:string;pk:number;bytes:number;refs:number}[]>;
}
interface CacheOptions {strict?:boolean;db?:CacheIndex;cacheRoot?:string;refreshCreatedAt?:boolean;force?:boolean;reconcile?:boolean}
function errorCode(error:unknown) {return error && typeof error === "object" && "code" in error ? error.code : undefined;}
export default class DiskCache {
	static CACHENDX?: CacheIndex;
	static CACHENDX_PENDING?: Promise<CacheIndex>;
	static ASSET_SUFFIX_SLUG = '.v603';

	static CACHE_GZIP_SUFFIX = '.gz';
	static BROWSER_HTML_SUFFIX = '.browser';
	static DEFAULT_CACHE_MAX_AGE_DAYS = 3;
	static DEFAULT_CACHE_MAX_DISK_GB = 10;
	static DEFAULT_TAFSIR_CACHE_MAX_DISK_GB = 6;
	static DEFAULT_CACHE_CLEANUP_INTERVAL_MINUTES = 10;
	static CACHE_MAINTENANCE_LAST_RUN = 0;
	static CACHE_MAINTENANCE_PENDING: Promise<unknown> | null = null;
	static CACHE_MAINTENANCE_LOCK = `${settings.publication.stateDir}/cache-maintenance.lock`;

	static diskCacheEnabled() {
		const value = (process.env.CACHE_DISK || '').toString().trim().toLowerCase();
		if (!value)
			return true;
		return !['0', 'false', 'no', 'off'].includes(value);
	}

	static cacheMaxAgeMs() {
		const configured = Number(runtime.settings?.cache?.maxAgeDays);
		const days = Number.isFinite(configured) && configured > 0
			? configured
			: DiskCache.DEFAULT_CACHE_MAX_AGE_DAYS;
		return days * 24 * 60 * 60 * 1000;
	}

	static cacheLimitBytes(type: string | null = null) {
		const setting = type === 'tafsir' ? 'maxTafsirDiskGB' : 'maxDiskGB';
		const fallback = type === 'tafsir'
			? DiskCache.DEFAULT_TAFSIR_CACHE_MAX_DISK_GB
			: DiskCache.DEFAULT_CACHE_MAX_DISK_GB;
		const configured = Number(runtime.settings?.cache?.[setting]);
		const gigabytes = Number.isFinite(configured) && configured > 0 ? configured : fallback;
		return Math.floor(gigabytes * 1024 * 1024 * 1024);
	}

	static cacheCleanupIntervalMs() {
		const configured = Number(runtime.settings?.cache?.cleanupIntervalMinutes);
		const minutes = Number.isFinite(configured) && configured > 0
			? configured
			: DiskCache.DEFAULT_CACHE_CLEANUP_INTERVAL_MINUTES;
		return minutes * 60 * 1000;
	}

	static isCacheFileFresh(filename: string) {
		if (!DiskCache.diskCacheEnabled())
			return false;
		try {
			const maxAgeMs = DiskCache.cacheMaxAgeMs();
			return Date.now() - fsSync.statSync(filename).birthtimeMs < maxAgeMs;
		} catch (error) {
			return false;
		}
	}

	static safeFilename(s: string) {
		s = trimToEmpty(s).toString().toLowerCase();
		s = s.replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
		return s || 'download';
	}

	static cacheSuffix() {
		return DiskCache.ASSET_SUFFIX_SLUG;
	}

	static cacheFileFromFilename(filename: string, extension: string = "html", directory: string = "", directoryType: string = "hadith") {
		extension = extension || 'html';
		const cacheDir = directory
			? DiskCache.cacheBookDirectory(directory, directoryType)
			: `${settings.publication.stateDir}/cache`;
		return directory
			? `${cacheDir}/${filename}.${extension}`
			: `${cacheDir}/${filename}${DiskCache.cacheSuffix()}.${extension}`;
	}

	static cacheBookDirectory(directory: string = "", directoryType: string = "hadith") {
		const book = (runtime.books || []).find(item => item && (item.alias === `${directory}` || `${item.id}` === `${directory}`));
		if (book && book.alias)
			directory = book.alias;
		directoryType = trimToEmpty(directoryType) || 'hadith';
		return `${settings.publication.stateDir}/cache/${DiskCache.safeFilename(directoryType)}${DiskCache.cacheSuffix()}/${DiskCache.safeFilename(directory)}`;
	}

	static cacheGzipFile(cachedFile: string) {
		return `${cachedFile}${DiskCache.CACHE_GZIP_SUFFIX}`;
	}

	static isCachedGzipFresh(cachedFile: string) {
		const gzipFile = DiskCache.cacheGzipFile(cachedFile);
		try {
			const cachedStats = fsSync.statSync(cachedFile);
			const gzipStats = fsSync.statSync(gzipFile);
			return gzipStats.mtimeMs >= cachedStats.mtimeMs;
		} catch (error) {
			return false;
		}
	}

	static cachedTextPathForRead(cachedFile: string) {
		if (!DiskCache.diskCacheEnabled())
			return null;
		const gzipFile = DiskCache.cacheGzipFile(cachedFile);
		if (DiskCache.isCacheFileFresh(gzipFile) && (!fsSync.existsSync(cachedFile) || DiskCache.isCachedGzipFresh(cachedFile)))
			return gzipFile;
		if (DiskCache.isCacheFileFresh(cachedFile))
			return cachedFile;
		return null;
	}

	static writeCachedTextFile(cachedFile: string, value: string | Buffer) {
		if (!DiskCache.diskCacheEnabled())
			return;
		const rendered = Buffer.isBuffer(value) ? value : Buffer.from(String(value ?? ""), 'utf8');
		fsSync.mkdirSync(path.dirname(cachedFile), { recursive: true });
		try { fsSync.unlinkSync(cachedFile); } catch (error) { if (errorCode(error) !== 'ENOENT') throw error; }
		fsSync.writeFileSync(cachedFile, rendered);
		if (!/\.(html|xml|txt|rss|atom|json)$/i.test(cachedFile))
			return;
		const gzFile = DiskCache.cacheGzipFile(cachedFile);
		try {
			const compressed = zlib.gzipSync(rendered);
			try { fsSync.unlinkSync(gzFile); } catch (error) { if (errorCode(error) !== 'ENOENT') throw error; }
			fsSync.writeFileSync(gzFile, compressed);
			try {
				fsSync.unlinkSync(cachedFile);
			} catch (unlinkError) {
				debug(`unable to delete uncompressed cache file: ${cachedFile}`, unlinkError);
			}
		} catch (error) {
			debug(`unable to write gzip cache file: ${cachedFile}`, error);
		}
	}

	static readCachedTextFile(cachedFile: string) {
		const cachedPath = DiskCache.cachedTextPathForRead(cachedFile);
		if (!cachedPath)
			return '';
		try {
			return cachedPath === DiskCache.cacheGzipFile(cachedFile)
				? zlib.gunzipSync(fsSync.readFileSync(cachedPath)).toString('utf8')
				: fsSync.readFileSync(cachedPath, 'utf8');
		} catch (error) {
			try {
				if (cachedPath === DiskCache.cacheGzipFile(cachedFile))
					return zlib.gunzipSync(fsSync.readFileSync(cachedPath)).toString('utf8');
				return fsSync.readFileSync(cachedFile, 'utf8');
			} catch (fallbackError) {
				return '';
			}
		}
	}

	static async setupCacheIndex() {
		if (DiskCache.CACHENDX !== undefined)
			return DiskCache.CACHENDX;
		if (!DiskCache.CACHENDX_PENDING) {
			debug('initializing cache index');
			DiskCache.CACHENDX_PENDING = DiskCache.openCacheIndex(`${settings.publication.stateDir}/cachendx.db`)
				.then(db => {
					DiskCache.CACHENDX = db;
					return db;
				}).finally(() => { DiskCache.CACHENDX_PENDING = undefined; });
		}
		return DiskCache.CACHENDX_PENDING;
	}

	static async openCacheIndex(filename: string) {
		const connection = await new Promise<Database>((resolve, reject) => {
      const connection = new Database(filename, error => error ? reject(error) : resolve(connection));
    });
    const db: CacheIndex = {
      runAsync: (statement, params = []) => new Promise((resolve,reject) => connection.run(statement,params,error => error ? reject(error) : resolve())),
      allAsync: (statement, params = []) => new Promise((resolve,reject) => connection.all<Awaited<ReturnType<CacheIndex["allAsync"]>>[number]>(statement,params,(error,rows) => error ? reject(error) : resolve(rows))),
    };
    let transaction = false;
		try {
			// PM2 workers share this index. Wait for short writes and let readers
			// continue while another connection writes.
			await db.runAsync('PRAGMA busy_timeout = 5000;');
			// Journal-mode changes can return SQLITE_BUSY immediately despite the
			// busy timeout when two workers initialize a new database together.
			const journalDeadline = Date.now() + 5000;
			for (;;) {
				try {
					await db.runAsync('PRAGMA journal_mode = WAL;');
					break;
				} catch (error) {
					if (errorCode(error) !== 'SQLITE_BUSY' || Date.now() >= journalDeadline)
						throw error;
					await new Promise(resolve => setTimeout(resolve, 50));
				}
			}
			// Serialize schema inspection/migration across workers, before publishing
			// this connection to any request or background maintenance task.
			await db.runAsync('BEGIN IMMEDIATE;');
			transaction = true;
			await DiskCache.ensureCacheIndexSchema(db);
			await db.runAsync('COMMIT;');
			transaction = false;
			return db;
		} catch (error) {
			if (transaction) await db.runAsync('ROLLBACK;').catch(() => {});
			await util.promisify(connection.close.bind(connection))().catch(() => {});
			throw error;
		}
	}

	static async ensureCacheIndexSchema(db: CacheIndex) {
		await db.runAsync('CREATE TABLE IF NOT EXISTS cachendx (id TEXT NOT NULL, filename TEXT NOT NULL, PRIMARY KEY(id, filename));');
		const columns = await db.allAsync('PRAGMA table_info(cachendx);');
		const idColumn = columns.find(column => column.name === 'id');
		const filenameColumn = columns.find(column => column.name === 'filename');
		if (idColumn?.pk && !filenameColumn?.pk) {
			debug('migrating cache index schema to many-to-many refs');
			await db.runAsync('DROP TABLE IF EXISTS cachendx_legacy;');
			await db.runAsync('ALTER TABLE cachendx RENAME TO cachendx_legacy;');
			await db.runAsync('CREATE TABLE cachendx (id TEXT NOT NULL, filename TEXT NOT NULL, PRIMARY KEY(id, filename));');
			await db.runAsync('INSERT OR IGNORE INTO cachendx(id, filename) SELECT id, filename FROM cachendx_legacy WHERE id IS NOT NULL AND filename IS NOT NULL;');
			await db.runAsync('DROP TABLE cachendx_legacy;');
		}
		await db.runAsync('CREATE INDEX IF NOT EXISTS cachendx_filename ON cachendx(filename);');
		await db.runAsync('CREATE TABLE IF NOT EXISTS cache_files (filename TEXT PRIMARY KEY, created_at INTEGER NOT NULL, size_bytes INTEGER NOT NULL, cache_type TEXT NOT NULL);');
		await db.runAsync('CREATE INDEX IF NOT EXISTS cache_files_fifo ON cache_files(created_at, filename);');
		await db.runAsync('CREATE INDEX IF NOT EXISTS cache_files_type_fifo ON cache_files(cache_type, created_at, filename);');
	}

	static async purgeStaleCacheIndexEntries(db: CacheIndex) {
		const batchSize = 1000;
		let lastFilename = '';
		let purgedFiles = 0;
		let purgedRows = 0;
		while (true) {
			const rows = await db.allAsync(
				'SELECT filename, COUNT(*) AS refs FROM cachendx WHERE filename > ? GROUP BY filename ORDER BY filename LIMIT ?;',
				[lastFilename, batchSize]
			);
			if (!rows || rows.length === 0)
				break;
			for (const row of rows) {
				lastFilename = row.filename;
				const fresh = DiskCache.isCacheFileFresh(row.filename)
					|| DiskCache.isCacheFileFresh(DiskCache.cacheGzipFile(row.filename));
				if (fresh)
					continue;
				await DiskCache.deleteManagedCacheFile(db, row.filename);
				purgedFiles++;
				purgedRows += Number(row.refs) || 0;
			}
			if (rows.length < batchSize)
				break;
		}
		if (purgedFiles > 0)
			debug(`purged ${purgedRows} stale or orphaned cache index entries for ${purgedFiles} files`);
		return { files: purgedFiles, rows: purgedRows };
	}

	static cacheFileType(filename: string) {
		const normalized = String(filename || '').replace(/\\/g, '/');
		const match = normalized.match(/\/cache\/(tafsir|hadith|trans|quran)(?:\.v[^/]+)?\//i);
		return match ? match[1].toLowerCase() : 'other';
	}

	static cacheStoredFile(filename: string) {
		let size = 0;
		let createdAt = null;
		for (const candidate of [DiskCache.cacheGzipFile(filename), filename]) {
			try {
				const stats = fsSync.statSync(candidate);
				if (stats.isFile()) {
					size += stats.size;
					createdAt = createdAt === null
						? Math.floor(stats.birthtimeMs || stats.mtimeMs)
						: Math.min(createdAt, Math.floor(stats.birthtimeMs || stats.mtimeMs));
				}
			} catch (error) {
				if (errorCode(error) !== 'ENOENT')
					debug('unable to inspect cache file:', error);
			}
		}
		return createdAt === null ? null : { size: size, createdAt: createdAt };
	}

	static async recordCacheFile(db: CacheIndex, filename: string, options: CacheOptions = {}) {
		options = options || {};
		const stored = DiskCache.cacheStoredFile(filename);
		if (!stored) {
			await db.runAsync('DELETE FROM cache_files WHERE filename=?;', [filename]);
			return false;
		}
		const updateCreatedAt = options.refreshCreatedAt ? ', created_at=excluded.created_at' : '';
		await db.runAsync(
			`INSERT INTO cache_files(filename, created_at, size_bytes, cache_type) VALUES (?, ?, ?, ?) ON CONFLICT(filename) DO UPDATE SET size_bytes=excluded.size_bytes, cache_type=excluded.cache_type${updateCreatedAt};`,
			[filename, stored.createdAt, stored.size, DiskCache.cacheFileType(filename)]
		);
		return true;
	}

	// Older releases wrote one or more browser variants beside each source.
	// Walk the disk during reconciliation because orphaned variants have no index row.
	static async removeLegacyBrowserFiles(directory: string) {
		let entries;
		try {
			entries = await fs.opendir(directory);
		} catch (error) {
			if (errorCode(error) === 'ENOENT') return 0;
			throw error;
		}
		let removed = 0;
		for await (const entry of entries) {
			const filename = path.join(directory, entry.name);
			if (entry.isDirectory()) {
				removed += await DiskCache.removeLegacyBrowserFiles(filename);
			} else if (entry.isFile() && /\.html\.browser-[0-9a-f]{16}(?:\.gz)?$/.test(entry.name)) {
				try {
					await fs.unlink(filename);
					removed++;
				} catch (error) {
					if (errorCode(error) !== 'ENOENT') throw error;
				}
			}
		}
		return removed;
	}

	static async reconcileCacheFiles(db: CacheIndex) {
		let lastFilename = '';
		while (true) {
			const rows = await db.allAsync(
				'SELECT DISTINCT filename FROM cachendx WHERE filename > ? ORDER BY filename LIMIT 1000;',
				[lastFilename]
			);
			if (!rows || rows.length === 0)
				break;
			for (const row of rows) {
				lastFilename = row.filename;
				await DiskCache.recordCacheFile(db, row.filename);
			}
			if (rows.length < 1000)
				break;
		}
		await db.runAsync('DELETE FROM cache_files WHERE filename NOT IN (SELECT DISTINCT filename FROM cachendx);');
	}

	static async deleteManagedCacheFile(db: CacheIndex, filename: string) {
		const candidates = [filename, DiskCache.cacheGzipFile(filename)];
		try {
			const directory = path.dirname(filename);
			const prefix = `${path.basename(filename)}${DiskCache.BROWSER_HTML_SUFFIX}-`;
			for (const entry of await fs.readdir(directory)) {
				if (entry.startsWith(prefix))
					candidates.push(path.join(directory, entry));
			}
		} catch (error) {
			if (errorCode(error) !== 'ENOENT')
				throw error;
		}
		for (const candidate of candidates) {
			try {
				await fs.unlink(candidate);
			} catch (error) {
				if (errorCode(error) !== 'ENOENT')
					throw error;
			}
		}
		await db.runAsync('DELETE FROM cachendx WHERE filename=?;', [filename]);
		await db.runAsync('DELETE FROM cache_files WHERE filename=?;', [filename]);
	}

	static async enforceCacheLimit(db: CacheIndex, type: string | null = null, limitBytes: number) {
		const where = type ? 'WHERE cache_type=?' : '';
		const params = type ? [type] : [];
		const totals = await db.allAsync(`SELECT COALESCE(SUM(size_bytes), 0) AS bytes FROM cache_files ${where};`, params);
		let bytes = Number(totals?.[0]?.bytes) || 0;
		let files = 0;
		while (bytes > limitBytes) {
			const rows = await db.allAsync(
				`SELECT filename, size_bytes FROM cache_files ${where} ORDER BY created_at, filename LIMIT 1000;`,
				params
			);
			if (!rows || rows.length === 0)
				break;
			for (const row of rows) {
				if (bytes <= limitBytes)
					break;
				await DiskCache.deleteManagedCacheFile(db, row.filename);
				bytes -= Number(row.size_bytes) || 0;
				files++;
			}
		}
		return { files: files, bytes: Math.max(0, bytes) };
	}

	static async runCacheMaintenance(options: CacheOptions = {}) {
		options = options || {};
		if (!DiskCache.diskCacheEnabled())
			return { disabled: true };
		if (!options.force && Date.now() - DiskCache.CACHE_MAINTENANCE_LAST_RUN < DiskCache.cacheCleanupIntervalMs())
			return null;
		if (DiskCache.CACHE_MAINTENANCE_PENDING)
			return DiskCache.CACHE_MAINTENANCE_PENDING;
		DiskCache.CACHE_MAINTENANCE_PENDING = (async () => {
			let lockAcquired = false;
			try {
				await fs.mkdir(DiskCache.CACHE_MAINTENANCE_LOCK);
				lockAcquired = true;
			} catch (error) {
				if (errorCode(error) === 'EEXIST') {
					try {
						const stats = await fs.stat(DiskCache.CACHE_MAINTENANCE_LOCK);
						if (Date.now() - stats.mtimeMs > 30 * 60 * 1000) {
							await fs.rmdir(DiskCache.CACHE_MAINTENANCE_LOCK);
							await fs.mkdir(DiskCache.CACHE_MAINTENANCE_LOCK);
							lockAcquired = true;
						} else {
							return { skipped: true };
						}
					} catch (lockError) {
						if (errorCode(lockError) === 'ENOENT')
							return { skipped: true };
						throw lockError;
					}
				} else {
					throw error;
				}
			}
			try {
				const db = options.db || await DiskCache.setupCacheIndex();
				if (options.reconcile) {
					const removed = await DiskCache.removeLegacyBrowserFiles(options.cacheRoot || `${settings.publication.stateDir}/cache`);
					if (removed) debug.info(`Removed ${removed} obsolete browser cache files`);
					await DiskCache.purgeStaleCacheIndexEntries(db);
					await DiskCache.reconcileCacheFiles(db);
				}
				const tafsir = await DiskCache.enforceCacheLimit(db, 'tafsir', DiskCache.cacheLimitBytes('tafsir'));
				const total = await DiskCache.enforceCacheLimit(db, null, DiskCache.cacheLimitBytes());
				DiskCache.CACHE_MAINTENANCE_LAST_RUN = Date.now();
				if (tafsir.files || total.files)
					debug(`FIFO cache eviction removed ${tafsir.files + total.files} files`);
				return { tafsir: tafsir, total: total };
			} finally {
				if (lockAcquired)
					await fs.rmdir(DiskCache.CACHE_MAINTENANCE_LOCK).catch(error => {
						if (errorCode(error) !== 'ENOENT')
							debug('unable to release cache maintenance lock:', error);
					});
			}
		})().finally(() => {
			DiskCache.CACHE_MAINTENANCE_PENDING = null;
		});
		return DiskCache.CACHE_MAINTENANCE_PENDING;
	}

	static scheduleCacheMaintenance() {
		if (Date.now() - DiskCache.CACHE_MAINTENANCE_LAST_RUN < DiskCache.cacheCleanupIntervalMs())
			return;
		setImmediate(() => DiskCache.runCacheMaintenance().catch(error => debug('cache maintenance failed:', error)));
	}

	static async indexCachedItem(keys: (string | number)[], value: string) {
		if (!DiskCache.diskCacheEnabled())
			return;
		const cachedb = await DiskCache.setupCacheIndex();
		keys = Array.from(new Set((keys || []).filter(Boolean).map(key => key.toString())));
		if (!value || keys.length < 1)
			return;
		await cachedb.runAsync(`DELETE FROM cachendx WHERE filename=?;`, [value]);
		for (const key of keys)
			await cachedb.runAsync(`INSERT OR IGNORE INTO cachendx(id, filename) VALUES (?, ?);`, [key, value]);
		await DiskCache.recordCacheFile(cachedb, value, { refreshCreatedAt: true });
		DiskCache.scheduleCacheMaintenance();
	}

	static async flushCachedFile(filename: string, options: CacheOptions = {}) {
		options = options || {};
		let deleted = false;
		const failures = [];
		const gzipFile = DiskCache.cacheGzipFile(filename);
		try {
			const stats = await fs.stat(filename);
			if (stats.isFile()) {
				await fs.unlink(filename);
				debug(`deleted file: ${filename}`);
				deleted = true;
			}
		} catch (error) {
			if (error && errorCode(error) !== 'ENOENT') {
				debug('unable to flush cache:', error);
				failures.push(error);
			}
		}
		try {
			const gzipStats = await fs.stat(gzipFile);
			if (gzipStats.isFile()) {
				await fs.unlink(gzipFile);
				debug(`deleted file: ${gzipFile}`);
				deleted = true;
			}
		} catch (error) {
			if (error && errorCode(error) !== 'ENOENT') {
				debug('unable to flush cache gzip:', error);
				failures.push(error);
			}
		}
		try {
			const directory = path.dirname(filename);
			const prefix = `${path.basename(filename)}${DiskCache.BROWSER_HTML_SUFFIX}-`;
			for (const entry of await fs.readdir(directory)) {
				if (!entry.startsWith(prefix))
					continue;
				await fs.unlink(path.join(directory, entry));
				deleted = true;
			}
		} catch (error) {
			if (error && errorCode(error) !== 'ENOENT') {
				debug('unable to flush browser-ready cache files:', error);
				failures.push(error);
			}
		}
		try {
			const cachedb = await DiskCache.setupCacheIndex();
			await cachedb.runAsync(`DELETE FROM cachendx WHERE filename=?;`, [filename]);
			await cachedb.runAsync(`DELETE FROM cache_files WHERE filename=?;`, [filename]);
		} catch (error) {
			debug('unable to clear cache index filename:', error);
			failures.push(error);
		}
		// Content-addressed fragments belong to every page that references them.
		// A page flush must preserve them; changed markup gets a new fragment hash.
		if (options.strict && failures.length > 0)
			throw failures[0];
		return deleted;
	}

	static async flushCacheContaining(key: string, options: CacheOptions = {}) {
		options = options || {};
		const strict = options.strict !== false;
		const cachedb = await DiskCache.setupCacheIndex();
		debug(`flushing cache containing '${key}'`);
		try {
			var rows = await cachedb.allAsync(`SELECT DISTINCT filename FROM cachendx WHERE id=?;`, [key]);
			if (rows) {
				for (const row of rows)
					await DiskCache.flushCachedFile(row.filename, { strict: strict });
				await cachedb.runAsync(`DELETE FROM cachendx WHERE id=?;`, [key]);
				debug('cache flush complete');
			}
		} catch (error) {
			debug('unable to flush cache:', error);
			if (strict)
				throw error;
		}
	}

	static async flushBookDiskCache(alias: string, options: CacheOptions = {}) {
		options = options || {};
		alias = trimToEmpty(alias).toLowerCase();
		if (!/^[a-z0-9][a-z0-9._-]*$/.test(alias) || DiskCache.safeFilename(alias) !== alias)
			throw new Error(`Invalid book cache alias: ${alias || '(empty)'}`);
		const cacheRoot = path.resolve(options.cacheRoot || `${settings.publication.stateDir}/cache`);
		const cachedb = options.db || await DiskCache.setupCacheIndex();
		const targets = new Set<string>();
		const book = (runtime.books || []).find(item => item && item.alias === alias);
		const directoryNames = new Set([alias]);
		if (book && /^\d+$/.test(`${book.id}`))
			directoryNames.add(`${book.id}`);
		const indexed = await cachedb.allAsync('SELECT DISTINCT filename FROM cachendx WHERE id IN (?, ?);', [alias, `book:${alias}`]);
		for (const row of indexed || []) {
			const filename = path.resolve(row.filename);
			const relative = path.relative(cacheRoot, filename);
			if (relative && !relative.startsWith('..') && !path.isAbsolute(relative))
				targets.add(filename);
		}
		let entries: fsSync.Dirent[] = [];
		try {
			entries = await fs.readdir(cacheRoot, { withFileTypes: true });
		} catch (error) {
			if (errorCode(error) !== 'ENOENT')
				throw error;
		}
		for (const entry of entries) {
			const entryPath = path.join(cacheRoot, entry.name);
			if (entry.isDirectory()) {
				for (const directoryName of directoryNames) {
					const bookDirectory = path.join(entryPath, directoryName);
					try {
						await fs.lstat(bookDirectory);
						targets.add(bookDirectory);
					} catch (error) {
						if (errorCode(error) !== 'ENOENT') throw error;
					}
				}
			} else {
				const base = entry.name.replace(/\.gz$/, '');
				if (base === `_${alias}` || base.startsWith(`_${alias}.`) || base.startsWith(`_${alias}_`) || base.startsWith(`_${alias}?`))
					targets.add(entryPath);
			}
		}
		let files = 0;
		let directories = 0;
		for (const target of targets) {
			const stats = await DiskCache.cachePathCounts(target);
			files += stats.files;
			directories += stats.directories;
			await fs.rm(target, { recursive: true, force: true });
			const prefix = `${target}${path.sep}`;
			// A prefix function forces a full scan of the multi-GB cache index.
			// Bound descendants lexically so both branches use filename indexes.
			const prefixEnd = `${target}${String.fromCharCode(path.sep.charCodeAt(0) + 1)}`;
			await cachedb.runAsync('DELETE FROM cachendx WHERE filename=? OR (filename>=? AND filename<?);', [target, prefix, prefixEnd]);
			await cachedb.runAsync('DELETE FROM cache_files WHERE filename=? OR (filename>=? AND filename<?);', [target, prefix, prefixEnd]);
		}
		await cachedb.runAsync('DELETE FROM cachendx WHERE id IN (?, ?);', [alias, `book:${alias}`]);
		return { alias, files, directories, targets: targets.size };
	}

	static async cachePathCounts(target: string): Promise<{files:number;directories:number}> {
		try {
			const stats = await fs.lstat(target);
			if (!stats.isDirectory())
				return { files: 1, directories: 0 };
			let files = 0;
			let directories = 1;
			for (const entry of await fs.readdir(target, { withFileTypes: true })) {
				const child = await DiskCache.cachePathCounts(path.join(target, entry.name));
				files += child.files;
				directories += child.directories;
			}
			return { files, directories };
		} catch (error) {
			if (errorCode(error) === 'ENOENT') return { files: 0, directories: 0 };
			throw error;
		}
	}

}

export function cacheBaseName(filename:string) {
  return filename && filename.endsWith(DiskCache.CACHE_GZIP_SUFFIX)
    ? filename.slice(0, -DiskCache.CACHE_GZIP_SUFFIX.length)
    : filename;
}

