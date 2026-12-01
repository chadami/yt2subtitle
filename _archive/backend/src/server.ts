import cors from "cors";
import express from "express";
import type { Server } from "node:http";
import { ZodError } from "zod";
import { env } from "./env.js";
import { closeDatabase } from "./db.js";
import { initDatabase } from "./migrate.js";
import { aiRouter } from "./routes/ai.js";
import { jobsRouter } from "./routes/jobs.js";
import { subtitlesRouter } from "./routes/subtitles.js";
import { localRouter } from "./routes/local.js";

import { restrictLocalAccess, isExtensionOrigin } from "./localAccess.js";

const app = express();
app.use(restrictLocalAccess);

app.use(express.json({ limit: "8mb" }));
app.use((req, res, next) => {
  const startedAt = Date.now();
  res.on("finish", () => {
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - startedAt}ms`);
  });
  next();
});
app.use(
  cors({
    origin: (origin, callback) => callback(null, origin ? isExtensionOrigin(origin) : false),
    credentials: false
  })
);

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.use("/api/ai", aiRouter);
app.use("/api/jobs", jobsRouter);
app.use("/api/subtitles", subtitlesRouter);
app.use("/api/local", localRouter);

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error instanceof ZodError) {
    const detail = error.issues.map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`).join("; ");
    console.warn(`Invalid request payload: ${detail}`);
    return res.status(400).json({ error: detail || "Invalid request payload", code: "INVALID_INPUT" });
  }
  const pgCode = typeof error === "object" && error !== null && "code" in error
    ? String((error as { code?: unknown }).code || "")
    : "";
  const status = typeof error === "object" && error !== null && "status" in error
    ? Number((error as { status?: unknown }).status)
    : pgCode === "22P02"
      ? 400
      : 500;
  const responseStatus = Number.isInteger(status) && status >= 400 && status < 600 ? status : 500;
  if (responseStatus >= 500) {
    console.error(error);
  } else {
    console.warn(error instanceof Error ? error.message : error);
  }
  res.status(responseStatus).json({
    error: pgCode === "22P02" ? "Invalid identifier format" : (error instanceof Error ? error.message : "Internal server error"),
    ...(pgCode ? { code: pgCode } : {})
  });
});

await initDatabase();
const { recoverInterruptedJobs } = await import("./localRecovery.js");
await recoverInterruptedJobs();

// In local mode the previous instance may still be shutting down (PGlite close is slow),
// so keep retrying the port for a few seconds instead of dying with EADDRINUSE.
function listen(attempt = 0): Server {
  const instance = app.listen(env.PORT, env.HOST, () => {
    console.log(`API listening on ${env.HOST}:${env.PORT} (local)`);
  });
  instance.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE" && attempt < 20) {
      console.warn(`Port ${env.PORT} is busy, retrying (${attempt + 1}/20)`);
      setTimeout(() => {
        server = listen(attempt + 1);
      }, 500);
      return;
    }
    throw error;
  });
  return instance;
}

let server: Server = listen();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    console.log(`Received ${signal}, shutting down`);
    server.close(() => {
      void closeDatabase().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
