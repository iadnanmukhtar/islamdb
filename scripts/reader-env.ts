import { host, readerPort, apiOrigin } from "./config.ts";
process.env.HOST ||= host;
process.env.PORT ||= String(readerPort);
process.env.ISLAMDB_API_ORIGIN ||= apiOrigin;
