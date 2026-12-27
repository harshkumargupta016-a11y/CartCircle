import fs from "node:fs";
import path from "node:path";
import express from "express";
import app from "./index";
import { getSeededDb } from "./session";
import { runSweep } from "./services/circle-service";

const envPath = path.join(process.cwd(), ".env");
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envPath);
}

const PORT = Number(process.env.PORT ?? process.env.API_PORT ?? 3001);
const distDir = path.join(process.cwd(), "dist");

if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api/")) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, "index.html"));
  });
}

void getSeededDb().then((db) => {
  console.log(`> CartCircle DB initialized (${db.driver})`);
});

setInterval(() => {
  void getSeededDb()
    .then((db) => runSweep(db, Date.now()))
    .catch((err) => {
      console.error("Background sweep error:", err);
    });
}, 15_000);

app.listen(PORT, "0.0.0.0", () => {
  console.log(`> CartCircle listening on http://0.0.0.0:${PORT}`);
});
