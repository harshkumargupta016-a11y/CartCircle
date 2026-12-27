const globalForRate = globalThis as unknown as {
  __cartcircleChatRates?: Map<string, number[]>;
};

export function checkChatRateLimit(userId: string, windowMs: number, maxMessages: number): boolean {
  if (!globalForRate.__cartcircleChatRates) {
    globalForRate.__cartcircleChatRates = new Map();
  }
  const now = Date.now();
  const prev = globalForRate.__cartcircleChatRates.get(userId) ?? [];
  const recent = prev.filter((ts) => now - ts < windowMs);
  if (recent.length >= maxMessages) {
    globalForRate.__cartcircleChatRates.set(userId, recent);
    return false;
  }
  recent.push(now);
  globalForRate.__cartcircleChatRates.set(userId, recent);
  return true;
}
