import { formatRupees } from "../../shared/brand";
import type { BillCheckResult, BillLineComparison } from "../../shared/types";

export interface BillCheckProvider {
  readonly providerName: string;
  verifyBillScreenshot(params: {
    imageDataUrl: string;
    expectedItems: Array<{ name: string; qty: number; totalPaise: number }>;
  }): Promise<BillCheckResult>;
}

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
