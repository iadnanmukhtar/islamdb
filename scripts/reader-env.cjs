const { host, readerPort, apiOrigin } = require("./config.cjs");
process.env.HOST ||= host;
process.env.PORT ||= String(readerPort);
process.env.ISLAMDB_API_ORIGIN ||= apiOrigin;
