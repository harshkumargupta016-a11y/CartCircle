import fs from "node:fs";
import path from "node:path";
import app from "./index";
import { getSeededDb } from "./session";
import { runSweep } from "./services/circle-service";

const envPath = path.join(process.cwd(), ".env");
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envPath);
}

if (!process.env.RESEND_API_KEY?.trim()) {
  console.error(
    [
      "",
      "Startup aborted: missing required RESEND_API_KEY environment variable.",
      "",
      "Add RESEND_API_KEY to your .env file (and optionally RESEND_FROM_EMAIL).",
      "",
    ].join("\n")
  );
  process.exit(1);
}

const PORT = Number(process.env.API_PORT ?? 3001);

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
  console.log(`> CartCircle Express API listening on http://localhost:${PORT}`);
});
