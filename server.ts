import { createServer } from "node:http";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import { setSocketServer } from "./src/server/realtime";
import { getDb } from "./src/db/local-db";
import { ensureSeeded } from "./src/db/seed";
import { runSweep } from "./src/server/services/circle-service";

const isProdArg = process.argv.includes("--prod");
const dev = !isProdArg && process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME ?? "localhost";
const port = Number(process.env.PORT ?? 3000);

const app = next({ dev, hostname, port, webpack: true });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const db = getDb();
  ensureSeeded(db);

  const httpServer = createServer((req, res) => {
    handle(req, res);
  });

  const io = new SocketIOServer(httpServer, {
    path: "/api/socket",
    addTrailingSlash: false,
    cors: { origin: "*" },
  });

  setSocketServer(io);

  io.on("connection", (socket) => {
    socket.on("circle:join", (circleId: string) => {
      if (typeof circleId === "string" && circleId.length < 64) {
        socket.join(`circle:${circleId}`);
      }
    });
    socket.on("circle:leave", (circleId: string) => {
      if (typeof circleId === "string") {
        socket.leave(`circle:${circleId}`);
      }
    });
  });

  // Background sweep every 15s for expired circles, 5-min takeovers, and 2h auto-confirmations
  setInterval(() => {
    try {
      runSweep(getDb(), Date.now());
    } catch (err) {
      console.error("Background sweep error:", err);
    }
  }, 15_000);

  httpServer.listen(port, () => {
    console.log(`> CartCircle ready on http://${hostname}:${port} (${dev ? "dev" : "prod"})`);
  });
});

