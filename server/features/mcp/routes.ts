import mcpModule from "./api/mcpRoutes.js";
import express from "express";
import cors from "cors";
import { isIP } from "node:net";
import { initializeDomain } from "../study/studyGateway.js";
export const mcpRoutes = express.Router();
mcpRoutes.use(
  cors({
    methods: ["POST", "OPTIONS"],
    allowedHeaders: [
      "Accept",
      "Content-Type",
      "MCP-Protocol-Version",
      "X-Request-ID",
    ],
    exposedHeaders: ["MCP-Protocol-Version", "X-Request-ID"],
    preflightContinue: true,
  }),
  (req, _res, next) => {
    const peer = req.socket.remoteAddress;
    const client = req.get("x-islamdb-client-ip");
    if (
      client &&
      isIP(client) &&
      ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(peer || "")
    )
      Object.assign(req, { clientIp: client });
    next();
  },
  express.json({ limit: "64kb" }),
  initializeDomain,
  mcpModule,
);
