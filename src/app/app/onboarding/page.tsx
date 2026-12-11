"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Phone, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/ToastRegion";
import { BRAND_CONFIG } from "@/config/brand";

export default function OnboardingPage() {
  const router = useRouter();
  const { notify } = useToast();

  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("+91 98260 11223");
  const [challengeId, setChallengeId] = useState("");
  const [otpHint, setOtpHint] = useState("4242");
  const [otp, setOtp] = useState("");
  const [firstName, setFirstName] = useState("");
  const [locality, setLocality] = useState("Vijay Nagar");
  const [womenSafetyOnly, setWomenSafetyOnly] = useState(false);
  const [dpdpConsent, setDpdpConsent] = useState(false);
  const [busy, setBusy] = useState(false);

  const requestOtp = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request_otp", phone }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Could not send OTP", "error");
        return;
      }
      setChallengeId(data.challengeId);
      setOtpHint(data.demoOtpHint ?? "4242");
      setStep("otp");
      notify(`Sandbox OTP sent to ${data.maskedPhone} (demo code: ${data.demoOtpHint})`, "info");
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (!dpdpConsent) {
      notify("Please accept the DPDP Act 2023 consent notice to continue.", "error");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify_otp",
          challengeId,
          otp,
          firstName,
          locality,
          womenSafetyOnly,
          dpdpConsent: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "OTP verification failed", "error");
        return;
      }
      notify(`Welcome ${firstName}! Your first-name profile is ready with Rs 250 sandbox balance.`, "success");
      router.push("/app");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-lg space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
            Mock Phone OTP Provider (MSG91 / Firebase Auth ready)
          </p>
          <h1 className="mt-1 text-3xl font-semibold text-[var(--cc-ink)]">
            First-name-only onboarding
          </h1>
          <p className="mt-1.5 text-sm text-[var(--cc-ink-muted)]">
            Neighbours only see your first name and trust badges—never your phone number or flat number.
          </p>
        </div>

        <Card className="p-6">
          {step === "phone" ? (
            <form onSubmit={requestOtp} className="space-y-4">
              <div>
                <label htmlFor="otp-phone" className="block text-sm font-semibold text-[var(--cc-ink)]">
                  Mobile number (India)
                </label>
                <p id="otp-phone-hint" className="text-xs text-[var(--cc-ink-muted)] mt-0.5">
                  Stored only as a one-way cryptographic hash for anti-spam &amp; strike enforcement.
                </p>
                <input
                  id="otp-phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  required
                  aria-describedby="otp-phone-hint"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-2 w-full min-h-12 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3.5 text-[var(--cc-ink)]"
                />
              </div>
              <Button type="submit" variant="primary" size="lg" fullWidth disabled={busy}>
                <Icon icon={Phone} size={18} />
                <span>{busy ? "Sending OTP..." : "Send verification OTP"}</span>
              </Button>
            </form>
          ) : (
            <form onSubmit={verifyOtp} className="space-y-4">
              <div>
                <label htmlFor="otp-code" className="block text-sm font-semibold text-[var(--cc-ink)]">
                  4-digit OTP
                </label>
                <p id="otp-code-hint" className="text-xs text-[var(--cc-ink-muted)] mt-0.5">
                  Sandbox demo code: <strong className="text-[var(--cc-green)] tabular-nums">{otpHint}</strong>
                </p>
                <input
                  id="otp-code"
                  name="otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  pattern="\d{4,6}"
                  maxLength={6}
                  aria-describedby="otp-code-hint"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  className="mt-2 w-full min-h-12 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3.5 text-[var(--cc-ink)] tabular-nums tracking-widest"
                />
              </div>

              <div>
                <label htmlFor="first-name" className="block text-sm font-semibold text-[var(--cc-ink)]">
                  First name only
                </label>
                <input
                  id="first-name"
                  name="firstName"
                  type="text"
                  autoComplete="given-name"
                  required
                  minLength={2}
                  maxLength={24}
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="mt-1.5 w-full min-h-12 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3.5 text-[var(--cc-ink)]"
                />
              </div>

              <div>
                <label htmlFor="home-locality" className="block text-sm font-semibold text-[var(--cc-ink)]">
                  Indore neighbourhood
                </label>
                <select
                  id="home-locality"
                  value={locality}
                  onChange={(e) => setLocality(e.target.value)}
                  className="mt-1.5 w-full min-h-12 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-[var(--cc-ink)]"
                >
                  <option value="Vijay Nagar">Vijay Nagar (Scheme 54)</option>
                  <option value="DAVV Campus">DAVV Campus Hostels</option>
                  <option value="Palasia">Palasia (Saket Nagar)</option>
                  <option value="Bhawarkuan">Bhawarkuan Square</option>
                </select>
              </div>

              <label className="flex items-start gap-2.5 text-sm cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={womenSafetyOnly}
                  onChange={(e) => setWomenSafetyOnly(e.target.checked)}
                  className="mt-1 h-5 w-5 accent-[var(--cc-green)]"
                />
                <span className="text-[var(--cc-ink)]">
                  <span className="font-medium inline-flex items-center gap-1">
                    <Icon icon={ShieldCheck} size={15} className="text-[var(--cc-green)]" />
                    Default to women-safety mode
                  </span>
                  <span className="block text-xs text-[var(--cc-ink-muted)]">
                    Daytime public society/campus gate pickup points only.
                  </span>
                </span>
              </label>

              <div className="rounded-[var(--cc-radius-md)] border border-[var(--cc-border)] bg-[var(--cc-surface-warm)] p-3.5">
                <label className="flex items-start gap-2.5 text-xs text-[var(--cc-ink)] cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={dpdpConsent}
                    onChange={(e) => setDpdpConsent(e.target.checked)}
                    className="mt-0.5 h-5 w-5 accent-[var(--cc-green)]"
                  />
                  <span>
                    <strong>DPDP Act 2023 Consent:</strong> I agree to {BRAND_CONFIG.name} processing my hashed phone number, first name, and approximate radius coordinates solely to coordinate neighbourhood basket pools. I can export or delete my account anytime in Profile.
                  </span>
                </label>
              </div>

              <Button type="submit" variant="primary" size="lg" fullWidth disabled={busy}>
                <Icon icon={CheckCircle2} size={18} />
                <span>{busy ? "Verifying..." : "Verify & enter CartCircle"}</span>
              </Button>
            </form>
          )}
        </Card>
      </div>
    </AppShell>
  );
}

