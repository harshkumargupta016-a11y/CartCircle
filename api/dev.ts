import app from "./index";
import { getSeededDb } from "./session";
import { runSweep } from "./services/circle-service";

const PORT = Number(process.env.API_PORT ?? 3001);

getSeededDb();

setInterval(() => {
  try {
    runSweep(getSeededDb(), Date.now());
  } catch (err) {
    console.error("Background sweep error:", err);
  }
}, 15_000);

app.listen(PORT, () => {
  console.log(`> CartCircle Express API listening on http://localhost:${PORT}`);
});
