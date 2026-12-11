import type { Server as SocketIOServer } from "socket.io";

const globalForRt = globalThis as unknown as {
  __cartcircleIo?: SocketIOServer;
  __cartcircleChatRates?: Map<string, number[]>;
};

export function setSocketServer(io: SocketIOServer): void {
  globalForRt.__cartcircleIo = io;
}

export function emitCircleUpdate(circleId: string, eventName: string, payload?: unknown): void {
  const io = globalForRt.__cartcircleIo;
  if (!io) return;
  io.to(`circle:${circleId}`).emit("circle:update", {
    circleId,
    eventName,
    payload,
    at: new Date().toISOString(),
  });
  io.emit("discover:update", { circleId, eventName });
}

export function checkChatRateLimit(userId: string, windowMs: number, maxMessages: number): boolean {
  if (!globalForRt.__cartcircleChatRates) {
    globalForRt.__cartcircleChatRates = new Map();
  }
  const now = Date.now();
  const prev = globalForRt.__cartcircleChatRates.get(userId) ?? [];
  const recent = prev.filter((ts) => now - ts < windowMs);
  if (recent.length >= maxMessages) {
    globalForRt.__cartcircleChatRates.set(userId, recent);
    return false;
  }
  recent.push(now);
  globalForRt.__cartcircleChatRates.set(userId, recent);
  return true;
}

