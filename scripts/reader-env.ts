import { host, readerPort, apiOrigin, settings } from "./config.ts";
process.env.HOST ||= host;
process.env.PORT ||= String(readerPort);
process.env.ISLAMDB_STATE_DIR ||= settings.publication.stateDir;
process.env.ISLAMDB_API_ORIGIN ||= apiOrigin;
process.env.ISLAMDB_PUBLIC_ORIGIN ||= settings.publication.publicOrigin || "";
process.env.ISLAMDB_WEBSUB_HUB ||= settings.publication.websubHub || "";
