import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, CheckCircle2, Mail, RefreshCw, ShieldCheck } from "lucide-react";
import { BRAND_CONFIG } from "@shared/brand";
import { AppShell } from "@/components/app/AppShell";
import { LocationPickerMap, type LatLngPoint } from "@/components/app/LocationPickerMap";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/ToastRegion";

export default function Onboarding() {
  const navigate = useNavigate();
  const { notify } = useToast();

  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [isNewUser, setIsNewUser] = useState(true);
  const [otp, setOtp] = useState("");
  const [firstName, setFirstName] = useState("");
  const [location, setLocation] = useState<LatLngPoint | null>(null);
  const [womenSafetyOnly, setWomenSafetyOnly] = useState(false);
  const [dpdpConsent, setDpdpConsent] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const id = setInterval(() => {
      setCooldownSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(id);
  }, [cooldownSec]);

  const sendOtp = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (typeof data.retryAfterSeconds === "number") {
          setCooldownSec(data.retryAfterSeconds);
        }
        const msg = data.error ?? "Could not send verification email. Please try again.";
        setErrorMsg(msg);
        notify(msg, "error");
        return;
      }
      setIsNewUser(Boolean(data.isNewUser));
      setStep("otp");
      setCooldownSec(Number(data.cooldownSeconds ?? 60));
      notify(`6-digit verification code sent to ${data.email}`, "info");
    } catch {
      const msg = "Network error while sending verification email. Please try again.";
      setErrorMsg(msg);
      notify(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleSendSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendOtp();
  };

  const handleVerifySubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (isNewUser) {
      if (!firstName.trim()) {
        setErrorMsg("Please enter your name to finish creating your profile.");
        return;
      }
      if (!location) {
        setErrorMsg("Please set your location using your browser or by placing a pin on the map.");
        return;
      }
      if (!dpdpConsent) {
        setErrorMsg("Please accept the DPDP Act 2023 consent notice to continue.");
        return;
      }
    }

    setBusy(true);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          otp,
          ...(isNewUser
            ? {
                firstName: firstName.trim(),
                lat: location?.lat,
                lng: location?.lng,
                womenSafetyOnly,
                dpdpConsent: true,
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error ?? "OTP verification failed.";
        setErrorMsg(msg);
        notify(msg, "error");
        return;
      }
      notify(`Welcome ${data.firstName ?? firstName}! You are signed in.`, "success");
      navigate("/app");
    } catch {
      const msg = "Network error while verifying your code. Please try again.";
      setErrorMsg(msg);
      notify(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-lg space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--cc-green)]">
            Email OTP Verification
          </p>
          <h1 className="mt-1 text-3xl font-semibold text-[var(--cc-ink)]">
            Sign in or create your neighbour profile
          </h1>
          <p className="mt-1.5 text-sm text-[var(--cc-ink-muted)]">
            Neighbours only see your first name and trust badges—never your email or flat number.
          </p>
        </div>

        <Card className="p-6">
          {errorMsg ? (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-[var(--cc-radius-md)] border border-[#e7b5b1] bg-[#fdf2f1] px-3.5 py-2.5 text-xs text-[#8f1f18]"
            >
              <Icon icon={AlertCircle} size={16} className="mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          ) : null}

          {step === "email" ? (
            <form onSubmit={handleSendSubmit} className="space-y-4">
              <div>
                <label htmlFor="otp-email" className="block text-sm font-semibold text-[var(--cc-ink)]">
                  Email address
                </label>
                <p id="otp-email-hint" className="text-xs text-[var(--cc-ink-muted)] mt-0.5">
                  We send a 6-digit code on your email.
                </p>
                <input
                  id="otp-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="priya.sharma@example.com"
                  aria-describedby="otp-email-hint"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-2 w-full min-h-12 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3.5 text-[var(--cc-ink)]"
                />
              </div>
              <Button type="submit" variant="primary" size="lg" fullWidth disabled={busy || cooldownSec > 0}>
                <Icon icon={Mail} size={18} />
                <span>
                  {busy
                    ? "Sending code..."
                    : cooldownSec > 0
                      ? `Wait ${cooldownSec}s to resend`
                      : "Send verification OTP"}
                </span>
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerifySubmit} className="space-y-4">
              <div className="flex items-center justify-between gap-2 rounded-[var(--cc-radius-md)] bg-[var(--cc-surface-mint)] px-3.5 py-2.5 text-xs">
                <span className="text-[var(--cc-ink)]">
                  Code sent to <strong>{email}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setStep("email");
                    setErrorMsg(null);
                  }}
                  className="underline font-semibold text-[var(--cc-green)] cursor-pointer"
                >
                  Change email
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="otp-code" className="block text-sm font-semibold text-[var(--cc-ink)]">
                    6-digit verification code
                  </label>
                  <button
                    type="button"
                    disabled={cooldownSec > 0 || busy}
                    onClick={() => void sendOtp()}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--cc-green)] disabled:text-[var(--cc-ink-subtle)] disabled:cursor-not-allowed cursor-pointer py-1"
                  >
                    <Icon icon={RefreshCw} size={13} />
                    <span>
                      {cooldownSec > 0 ? `Resend in ${cooldownSec}s` : "Resend OTP"}
                    </span>
                  </button>
                </div>
                <p id="otp-code-hint" className="text-xs text-[var(--cc-ink-muted)] mt-0.5">
                  Check your inbox (expires in 5 minutes, max 5 attempts).
                </p>
                <input
                  id="otp-code"
                  name="otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  pattern="\d{6}"
                  maxLength={6}
                  placeholder="123456"
                  aria-describedby="otp-code-hint"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  className="mt-2 w-full min-h-12 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3.5 text-[var(--cc-ink)] tabular-nums tracking-[0.25em]"
                />
              </div>

              {isNewUser ? (
                <>
                  <div>
                    <label htmlFor="first-name" className="block text-sm font-semibold text-[var(--cc-ink)]">
                      Your name
                    </label>
                    <input
                      id="first-name"
                      name="firstName"
                      type="text"
                      autoComplete="given-name"
                      required
                      minLength={2}
                      maxLength={24}
                      placeholder="e.g. Priya"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="mt-1.5 w-full min-h-12 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3.5 text-[var(--cc-ink)]"
                    />
                  </div>

                  <div>
                    <span className="block text-sm font-semibold text-[var(--cc-ink)] mb-1.5">
                      Your location
                    </span>
                    <LocationPickerMap value={location} onChange={setLocation} />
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
                        <strong>DPDP Act 2023 Consent:</strong> I agree to {BRAND_CONFIG.name} processing my email hash, first name, and approximate coordinates solely to coordinate neighbourhood basket pools.
                      </span>
                    </label>
                  </div>
                </>
              ) : null}

              <Button type="submit" variant="primary" size="lg" fullWidth disabled={busy}>
                <Icon icon={CheckCircle2} size={18} />
                <span>
                  {busy
                    ? "Verifying..."
                    : isNewUser
                      ? "Create profile & enter CartCircle"
                      : "Verify & sign in"}
                </span>
              </Button>
            </form>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
