export interface OtpChallenge {
  challengeId: string;
  maskedPhone: string;
  /** Only populated in mock/sandbox environments for easy reviewer testing */
  demoOtpHint?: string;
}

export interface AuthProvider {
  readonly providerName: string;
  requestOtp(phoneE164: string): Promise<OtpChallenge>;
  verifyOtp(challengeId: string, otp: string): Promise<{ verified: boolean; phoneHash: string }>;
}

function hashPhone(phone: string): string {
  // Deterministic non-reversible demo hash (in prod use HMAC-SHA256 with server secret)
  let h = 2166136261;
  for (let i = 0; i < phone.length; i++) {
    h ^= phone.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `ph_${(h >>> 0).toString(16).padStart(8, "0")}`;
}

export class MockOtpProvider implements AuthProvider {
  readonly providerName = "MockOtpProvider (Drop-in ready for MSG91 / Firebase Auth)";
  private pending = new Map<string, { phone: string; otp: string }>();

  async requestOtp(phoneE164: string): Promise<OtpChallenge> {
    const clean = phoneE164.replace(/\s+/g, "");
    const otp = "4242"; // Predictable 4-digit sandbox OTP for reviewers
    const challengeId = `otp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.pending.set(challengeId, { phone: clean, otp });
    const tail = clean.slice(-4);
    return {
      challengeId,
      maskedPhone: `+91 ••••••${tail}`,
      demoOtpHint: otp,
    };
  }

  async verifyOtp(
    challengeId: string,
    otp: string
  ): Promise<{ verified: boolean; phoneHash: string }> {
    const entry = this.pending.get(challengeId);
    // Also accept demo OTP 4242 cleanly across stateless restarts
    if (!entry && otp.trim() === "4242") {
      return { verified: true, phoneHash: hashPhone(challengeId) };
    }
    if (!entry || entry.otp !== otp.trim()) {
      return { verified: false, phoneHash: "" };
    }
    this.pending.delete(challengeId);
    return { verified: true, phoneHash: hashPhone(entry.phone) };
  }
}

export const authProvider: AuthProvider = new MockOtpProvider();

