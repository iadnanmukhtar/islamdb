import crypto from "crypto";

import path from "path";
import settingsModule from "../../../../scripts/config.js";
import { promises as fs } from "node:fs";

const { settings } = settingsModule;
export class RuntimeRefreshCoordinator {
	readonly markerFile: string;
	seenGeneration = '';
	private seenSignature = '';
	private refreshPromise: Promise<boolean> | null = null;

	constructor(options: {markerFile?: string} = {}) {
		this.markerFile = options.markerFile || path.join(settings.publication.stateDir, 'runtime-refresh.generation');
	}

	async publish(options: {invalidateLocal?: boolean} = {}) {
		const generation = `${Date.now()}-${process.pid}-${crypto.randomBytes(8).toString('hex')}`;
		const directory = path.dirname(this.markerFile);
		const temporaryFile = `${this.markerFile}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
		await fs.mkdir(directory, { recursive: true });
		await fs.writeFile(temporaryFile, `${generation}\n`, 'utf8');
		await fs.rename(temporaryFile, this.markerFile);
		// Only acknowledge our own publication. Another worker may have published
		// between rename and read; consuming its generation would skip its refresh.
		if (!options.invalidateLocal)
			this.seenGeneration = generation;
		this.seenSignature = '';
		return generation;
	}

	async ensureCurrent(refresh: () => Promise<void>) {
		if (this.refreshPromise)
			return this.refreshPromise;
		const state = await this.markerState();
		if (!state.generation || state.generation === this.seenGeneration) {
			this.seenSignature = state.signature;
			return false;
		}
		if (this.refreshPromise)
			return this.refreshPromise;

		this.refreshPromise = (async () => {
			await refresh();
			this.seenGeneration = state.generation;
			this.seenSignature = state.signature;
			return true;
		})();
		try {
			return await this.refreshPromise;
		} finally {
			this.refreshPromise = null;
		}
	}

	private async markerState() {
		try {
			const stats = await fs.stat(this.markerFile, { bigint: true });
			const signature = `${stats.dev}:${stats.ino}:${stats.mtimeNs}:${stats.size}`;
			if (signature === this.seenSignature)
				return { generation: this.seenGeneration, signature: signature };
			const generation = (await fs.readFile(this.markerFile, 'utf8')).trim();
			return { generation: generation, signature: signature };
		} catch (err) {
			if (err instanceof Error && 'code' in err && err.code === 'ENOENT')
				return { generation: '', signature: 'missing' };
			throw err;
		}
	}
}

export default new RuntimeRefreshCoordinator();
