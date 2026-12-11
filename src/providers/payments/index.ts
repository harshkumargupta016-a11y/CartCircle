export interface UpiTopupIntent {
  intentId: string;
  providerLabel: string;
  amountPaise: number;
  upiHandle: string;
  status: "created" | "succeeded";
  sandboxMode: true;
}

export interface PaymentProvider {
  readonly providerName: string;
  createUpiTopupIntent(params: {
    userId: string;
    amountPaise: number;
    upiHandle: string;
    idempotencyKey: string;
  }): Promise<UpiTopupIntent>;
}

/**
 * Razorpay / Cashfree-style Sandbox UPI provider.
 * In production, replace with signed webhook-verified payment aggregator escrow calls.
 */
export class SandboxUpiProvider implements PaymentProvider {
  readonly providerName = "SandboxUpiProvider (Razorpay/Cashfree-style mock)";

  async createUpiTopupIntent(params: {
    userId: string;
    amountPaise: number;
    upiHandle: string;
    idempotencyKey: string;
  }): Promise<UpiTopupIntent> {
    if (params.amountPaise < 1000 || params.amountPaise > 500000) {
      throw new Error("Sandbox top-up must be between Rs 10 and Rs 5,000.");
    }
    if (!params.upiHandle.includes("@")) {
      throw new Error("Enter a valid UPI ID (for example, aarav@okaxis).");
    }
    return {
      intentId: `pay_sbx_${params.idempotencyKey.slice(0, 12)}`,
      providerLabel: "Sandbox UPI (Razorpay/Cashfree Interface)",
      amountPaise: params.amountPaise,
      upiHandle: params.upiHandle.trim().toLowerCase(),
      status: "succeeded",
      sandboxMode: true,
    };
  }
}

export const paymentProvider: PaymentProvider = new SandboxUpiProvider();

