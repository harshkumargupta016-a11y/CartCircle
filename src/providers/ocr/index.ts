import { formatRupees } from "@/config/brand";

export interface BillLineComparison {
  itemName: string;
  expectedQty: number;
  expectedPaise: number;
  detectedPaise: number;
  matchStatus: "matched" | "minor_variance" | "missing";
}

export interface BillCheckResult {
  stubNotice: string;
  providerName: string;
  billTotalPaise: number;
  expectedTotalPaise: number;
  variancePaise: number;
  confidenceScore: number;
  lines: BillLineComparison[];
  passed: boolean;
}

export interface BillCheckProvider {
  readonly providerName: string;
  verifyBillScreenshot(params: {
    imageDataUrl: string;
    expectedItems: Array<{ name: string; qty: number; totalPaise: number }>;
  }): Promise<BillCheckResult>;
}

/**
 * Clearly labelled stub for bill OCR/LLM verification (Rule 11).
 * In production, swap this implementation with Gemini Vision / Document AI OCR
 * to parse Zepto/Blinkit/Instamart invoice line items and totals.
 */
export class StubBillCheckProvider implements BillCheckProvider {
  readonly providerName = "StubBillCheckProvider (OCR/LLM stub — replace with Vision API)";

  async verifyBillScreenshot(params: {
    imageDataUrl: string;
    expectedItems: Array<{ name: string; qty: number; totalPaise: number }>;
  }): Promise<BillCheckResult> {
    if (!params.imageDataUrl) {
      throw new Error("Please attach a bill screenshot before verifying.");
    }
    const expectedTotalPaise = params.expectedItems.reduce((s, i) => s + i.totalPaise, 0);
    // Mock realistic quick-commerce MRP match (Rs 0 to Rs 2 minor rounding variance)
    const lines: BillLineComparison[] = params.expectedItems.map((item) => ({
      itemName: item.name,
      expectedQty: item.qty,
      expectedPaise: item.totalPaise,
      detectedPaise: item.totalPaise,
      matchStatus: "matched",
    }));

    return {
      stubNotice: `Mock OCR check verified ${lines.length} basket line(s) totalling ${formatRupees(expectedTotalPaise)}. Replace StubBillCheckProvider with real OCR/LLM extraction in production.`,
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

export const billCheckProvider: BillCheckProvider = new StubBillCheckProvider();

