import debug from "debug";
import { queryRequest } from "../../../slowQuery.js";
type Logger = debug.Debugger & {
  info(...args: unknown[]): void;
  error(...args: unknown[]): void;
  slow(label: string, elapsedMs: number, details?: string): void;
  __hadithdbAlwaysMethods?: boolean;
};
const debugFactory = debug as typeof debug & { __hadithdbTimestampedFormat?: boolean };
import util from "util";

if (!debugFactory.__hadithdbTimestampedFormat) {
	const originalFormatArgs = debugFactory.formatArgs;

	debugFactory.formatArgs = function formatHadithdbDebugArgs(args) {
		originalFormatArgs.call(this, args);
		if (debugFactory.inspectOpts && debugFactory.inspectOpts.hideDate)
			return;
		if (!('useColors' in this && this.useColors))
			return;
		const timestamp = new Date().toISOString();
		args[0] = `${timestamp} ${args[0]}`;
	};

	Object.defineProperty(debugFactory, '__hadithdbTimestampedFormat', {
		value: true,
		enumerable: false
	});
}

function createLogger(namespace: string) {
	const logger = debugFactory(namespace) as Logger;
	if (!logger.__hadithdbAlwaysMethods) {
		logger.info = (...args) => logAlways(logger, 'INFO', args);
		logger.error = (...args) => logAlways(logger, 'ERROR', args);
		logger.slow = (label, elapsedMs, details) => {
			elapsedMs = Number(elapsedMs);
			if (!Number.isFinite(elapsedMs) || elapsedMs < slowDependencyThresholdMs())
				return;
			const suffix = details ? ` ${details}` : '';
			logAlways(logger, 'INFO', [`slow dependency ${label} ${elapsedMs}ms${suffix}`], { includeRequestUrl: true });
		};
		Object.defineProperty(logger, '__hadithdbAlwaysMethods', {
			value: true,
			enumerable: false
		});
	}
	return logger;
}

function logAlways(logger: Logger, level: string, args: unknown[], options: { includeRequestUrl?: boolean } = {}) {
	const message = util.formatWithOptions(debugFactory.inspectOpts as import("node:util").InspectOptions ?? {}, ...args);
	const requestUrl = (level === 'ERROR' || options.includeRequestUrl) ? (queryRequest.getStore()?.url || "") : '';
	if (logger.enabled) {
		if (requestUrl)
			logger(`URL: ${requestUrl}`);
		logger(`${level}: ${message}`);
		return;
	}
	const namespace = logger.namespace || 'hadithdb';
	if (requestUrl)
		debugFactory.log(formatPlain(namespace, 'URL', requestUrl));
	debugFactory.log(formatPlain(namespace, level, message));
}

function formatPlain(namespace: string, level: string, message: string) {
	const timestamp = debugFactory.inspectOpts && debugFactory.inspectOpts.hideDate
		? ''
		: `${new Date().toISOString()} `;
	return `${timestamp}${namespace} ${level}: ${message}`;
}

function slowDependencyThresholdMs() {
	const value = Number(process.env.SLOW_DEPENDENCY_MS || 500);
	return Number.isFinite(value) && value >= 0 ? value : 500;
}

export default createLogger;
