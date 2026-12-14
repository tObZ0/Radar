import "server-only";
import pino from "pino";

export const log = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { svc: "web" },
  redact: { paths: ["req.headers.cookie", "req.headers.authorization", "password", "*.password", "token"], censor: "[redacted]" },
});
