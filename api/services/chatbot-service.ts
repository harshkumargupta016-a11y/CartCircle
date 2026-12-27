import { GoogleGenAI } from "@google/genai";
import { BRAND_CONFIG, formatRupees } from "../../shared/brand";
import type { AppUserSummary } from "../../shared/types";
import type { DbAdapter } from "../db";
import { listNearbyCircles } from "./circle-service";
import { checkChatRateLimit } from "./rate-limit";
import { getUserWalletSummary } from "./wallet-service";

export async function askCartCircleAssistant(
  db: DbAdapter,
  params: {
    user: AppUserSummary | null;
    message: string;
    previousInteractionId?: string;
  }
): Promise<{ reply: string; interactionId?: string; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }

  const rateKey = params.user?.id ?? "anon";
  if (!checkChatRateLimit(`bot:${rateKey}`, 15_000, 8)) {
    throw new Error("Too many chatbot requests. Please wait a few seconds.");
  }

  const nearby = await listNearbyCircles(db, {
    lat: params.user?.lat ?? 22.7532,
    lng: params.user?.lng ?? 75.8937,
    radiusMeters: 5000,
    viewerUserId: params.user?.id,
  });

  const wallet = params.user ? await getUserWalletSummary(db, params.user.id) : null;

  const liveContext = [
    `Active neighbour: ${params.user ? `${params.user.firstName} (${params.user.locality}, Trust ${params.user.trustScore})` : "Guest visitor"}`,
    wallet
      ? `Wallet: Available ${formatRupees(wallet.availablePaise)}, Locked ${formatRupees(wallet.lockedPaise)}`
      : null,
    `Nearby live circles (${nearby.length}): ${nearby
      .slice(0, 5)
      .map(
        (c) =>
          `"${c.title}" [${c.platformLabel}, ${c.status}, ${formatRupees(c.totalPaise)}/${formatRupees(c.thresholdPaise)}, ${c.locality}]`
      )
      .join("; ")}`,
  ]
    .filter(Boolean)
    .join("\n");

  const systemInstruction = `You are the ${BRAND_CONFIG.name} Assistant for an Indore hyperlocal community-ordering app.
Answer concisely in warm, plain English (with occasional natural Hinglish where helpful). Never invent prices or fake circles.
Key rules you know:
- Neighbours within 100-500 m pool items on Zepto/Blinkit/Instamart; the volunteer host copies the checklist and places the order (CartCircle never integrates with store APIs).
- Wallet balance locks when adding items. Pre-order cancel unlocks 100% free. Post-order cancel deducts ONLY the real cost of that item and lists it "Up for grabs" for 5 minutes.
- Once the basket hits the threshold, the host locks the cart and places the order immediately (no waiting for check-in). Members then receive an email, head to the fair pickup point (never say "equidistant", always say "fair pickup point"), and check in when they arrive.
- The host waits 10 minutes at the pickup point, then keeps unclaimed items for later collection. The member still pays.
- Handover releases at >=80% confirmations or after 2 hours with zero open disputes.
- Restricted items (alcohol, tobacco) are blocked.

Current live state:
${liveContext}`;

  const client = new GoogleGenAI({ apiKey });

  const interaction = await client.interactions.create({
    model: "gemini-3.1-flash-lite",
    input: params.message.trim(),
    system_instruction: systemInstruction,
    ...(params.previousInteractionId
      ? { previous_interaction_id: params.previousInteractionId }
      : {}),
  });

  const textOutput =
    (interaction as { output_text?: string | null }).output_text ??
    extractTextFromOutputs((interaction as { outputs?: unknown[] }).outputs) ??
    "Sorry, I could not generate a response right now.";

  return {
    reply: textOutput,
    interactionId: interaction.id,
    model: "gemini-3.1-flash-lite",
  };
}

function extractTextFromOutputs(outputs?: unknown[]): string | null {
  if (!Array.isArray(outputs)) return null;
  const parts: string[] = [];
  for (const out of outputs) {
    if (out && typeof out === "object" && "text" in out && typeof (out as { text: unknown }).text === "string") {
      parts.push((out as { text: string }).text);
    }
  }
  return parts.length > 0 ? parts.join("\n") : null;
}
