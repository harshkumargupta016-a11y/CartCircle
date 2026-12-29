import fs from "node:fs";
import path from "node:path";
import app from "./index";
import { getSeededDb } from "./session";
import { runSweep } from "./services/circle-service";

const envPath = path.join(process.cwd(), ".env");
if (fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envPath);
}

const hasGmail = Boolean(process.env.GMAIL_USER?.trim() && process.env.GMAIL_APP_PASSWORD?.trim());
const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());

if (!hasGmail && !hasResend) {
  console.error(
    [
      "",
      "Startup aborted: no email provider configured.",
      "",
      "Recommended (sends to ALL user emails, no domain needed):",
      "  GMAIL_USER=you@gmail.com",
      "  GMAIL_APP_PASSWORD=16-char-google-app-password",
      "",
      "Or use Resend (requires a verified domain to send to other users):",
      "  RESEND_API_KEY=re_xxxxxxxxx",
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
