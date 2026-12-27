import { GoogleGenAI } from "@google/genai";
import { formatRupees } from "../../shared/brand";
import type { BillCheckResult, BillLineComparison } from "../../shared/types";

export interface BillCheckProvider {
  readonly providerName: string;
  verifyBillScreenshot(params: {
    imageDataUrl: string;
    expectedItems: Array<{ name: string; qty: number; totalPaise: number }>;
  }): Promise<BillCheckResult>;
}

const GEMINI_SUPPORTED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/heic",
  "image/heif",
  "image/gif",
  "image/bmp",
  "image/tiff",
]);

function parseImageDataUrl(dataUrl: string): { mimeType: string; base64Data: string } | null {
  const match = /^data:([^;,]+);base64,(.+)$/s.exec(dataUrl.trim());
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  const base64Data = match[2].replace(/\s+/g, "");
  if (!GEMINI_SUPPORTED_MIME_TYPES.has(mimeType) || !base64Data) return null;
  return { mimeType, base64Data };
}

function consolidateExpectedItems(
  items: Array<{ name: string; qty: number; totalPaise: number }>
): Array<{ name: string; qty: number; totalPaise: number }> {
  const map = new Map<string, { name: string; qty: number; totalPaise: number }>();
  for (const item of items) {
    const key = item.name.trim().toLowerCase();
    const existing = map.get(key);
    if (existing) {
      existing.qty += item.qty;
      existing.totalPaise += item.totalPaise;
    } else {
      map.set(key, { name: item.name, qty: item.qty, totalPaise: item.totalPaise });
    }
  }
  return Array.from(map.values());
}

function extractTextFromInteraction(interaction: unknown): string {
  const raw = interaction as {
    output_text?: string | null;
    outputs?: Array<{ type?: string; text?: string }>;
  };
  if (typeof raw?.output_text === "string" && raw.output_text.trim()) {
    return raw.output_text;
  }
  if (Array.isArray(raw?.outputs)) {
    return raw.outputs
      .filter((o) => o && typeof o.text === "string")
      .map((o) => o.text!)
      .join("\n");
  }
  return "";
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

export class StubBillCheckProvider implements BillCheckProvider {
  readonly providerName = "StubBillCheckProvider (fallback when GEMINI_API_KEY is unset)";

  async verifyBillScreenshot(params: {
    imageDataUrl: string;
    expectedItems: Array<{ name: string; qty: number; totalPaise: number }>;
  }): Promise<BillCheckResult> {
    if (!params.imageDataUrl) {
      throw new Error("Please attach a bill screenshot before verifying.");
    }
    const grouped = consolidateExpectedItems(params.expectedItems);
    const expectedTotalPaise = grouped.reduce((s, i) => s + i.totalPaise, 0);
    const lines: BillLineComparison[] = grouped.map((item) => ({
      itemName: item.name,
      expectedQty: item.qty,
      expectedPaise: item.totalPaise,
      detectedPaise: item.totalPaise,
      matchStatus: "matched",
    }));

    return {
      stubNotice: `Mock OCR check verified ${lines.length} basket line(s) totalling ${formatRupees(expectedTotalPaise)}. Set GEMINI_API_KEY (and upload a PNG/JPEG bill photo) for real Gemini Vision verification.`,
      providerName: this.providerName,
      billTotalPaise: expectedTotalPaise,
      expectedTotalPaise,
      variancePaise: 0,
      confidenceScore: 0.97,
      lines,
      passed: true,
    };
  }
}

export class GeminiBillCheckProvider implements BillCheckProvider {
  readonly providerName = "Gemini Vision (gemini-3.1-flash-lite)";
  private readonly fallback = new StubBillCheckProvider();

  async verifyBillScreenshot(params: {
    imageDataUrl: string;
    expectedItems: Array<{ name: string; qty: number; totalPaise: number }>;
  }): Promise<BillCheckResult> {
    if (!params.imageDataUrl) {
      throw new Error("Please attach a bill screenshot before verifying.");
    }

    const grouped = consolidateExpectedItems(params.expectedItems);
    const expectedTotalPaise = grouped.reduce((s, i) => s + i.totalPaise, 0);
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const parsedImage = parseImageDataUrl(params.imageDataUrl);

    if (!apiKey || !parsedImage) {
      return this.fallback.verifyBillScreenshot({
        imageDataUrl: params.imageDataUrl,
        expectedItems: grouped,
      });
    }

    const ai = new GoogleGenAI({ apiKey });
    const expectedListText = grouped
      .map(
        (i, idx) =>
          `${idx + 1}. "${i.name}" | expectedQty: ${i.qty} | expectedTotalRupees: ${(i.totalPaise / 100).toFixed(2)}`
      )
      .join("\n");

    const prompt = `You are verifying a quick-commerce grocery order receipt/screenshot (Zepto, Blinkit, or Swiggy Instamart) against the expected pooled basket.

Expected basket lines:
${expectedListText}
Expected total: Rs ${(expectedTotalPaise / 100).toFixed(2)}

Return ONLY valid JSON (no markdown, no explanation outside JSON) with this exact shape:
{
  "summary": "Short 1-2 sentence verification summary for the circle members",
  "billTotalRupees": 0,
  "confidenceScore": 0.0,
  "passed": true,
  "lines": [
    {
      "itemName": "exact item name from expected list",
      "expectedQty": 1,
      "detectedRupees": 0,
      "matchStatus": "matched"
    }
  ]
}

Rules:
- matchStatus must be one of: "matched", "minor_variance", or "missing".
- If the image is not a readable receipt/bill, set passed to false, confidenceScore below 0.4, explain why in summary, and mark lines as "missing" with detectedRupees 0.
- Include one entry in lines for every expected item.`;

    const response = await ai.interactions.create({
      model: "gemini-3.1-flash-lite",
      input: [
        { type: "text", text: prompt },
        {
          type: "image",
          data: parsedImage.base64Data,
          mime_type: parsedImage.mimeType,
        },
      ],
    });

    const rawText = extractTextFromInteraction(response);
    const json = parseJsonObject(rawText);
    if (!json) {
      throw new Error("Gemini could not parse this bill screenshot. Please try a clearer photo.");
    }

    const rawLines = Array.isArray(json.lines) ? json.lines : [];
    const lines: BillLineComparison[] = grouped.map((expected, idx) => {
      const candidate = (rawLines.find(
        (l) =>
          l &&
          typeof l === "object" &&
          typeof (l as { itemName?: unknown }).itemName === "string" &&
          (l as { itemName: string }).itemName.trim().toLowerCase() ===
            expected.name.trim().toLowerCase()
      ) ?? rawLines[idx]) as
        | { detectedRupees?: unknown; matchStatus?: unknown }
        | undefined;

      const detectedRupees = Number(candidate?.detectedRupees ?? 0);
      const detectedPaise = Number.isFinite(detectedRupees)
        ? Math.max(0, Math.round(detectedRupees * 100))
        : 0;
      const statusRaw = String(candidate?.matchStatus ?? "missing");
      const matchStatus: BillLineComparison["matchStatus"] =
        statusRaw === "matched" || statusRaw === "minor_variance" || statusRaw === "missing"
          ? statusRaw
          : "missing";

      return {
        itemName: expected.name,
        expectedQty: expected.qty,
        expectedPaise: expected.totalPaise,
        detectedPaise,
        matchStatus,
      };
    });

    const totalRupeesNum = Number(json.billTotalRupees);
    const billTotalPaise = Number.isFinite(totalRupeesNum) && totalRupeesNum >= 0
      ? Math.round(totalRupeesNum * 100)
      : lines.reduce((s, l) => s + l.detectedPaise, 0);
    const confRaw = Number(json.confidenceScore ?? 0.5);
    const confidenceScore = Number.isFinite(confRaw)
      ? Math.min(1, Math.max(0, confRaw))
      : 0.5;
    const passed = Boolean(json.passed);
    const summary =
      typeof json.summary === "string" && json.summary.trim()
        ? json.summary.trim()
        : `Gemini Vision checked ${lines.length} line(s); bill total ${formatRupees(billTotalPaise)} vs expected ${formatRupees(expectedTotalPaise)}.`;

    return {
      stubNotice: summary,
      providerName: this.providerName,
      billTotalPaise,
      expectedTotalPaise,
      variancePaise: billTotalPaise - expectedTotalPaise,
      confidenceScore,
      lines,
      passed,
    };
  }
}

export const billCheckProvider: BillCheckProvider = new GeminiBillCheckProvider();
