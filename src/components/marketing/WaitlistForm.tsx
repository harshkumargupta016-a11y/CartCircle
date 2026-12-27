"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { useToast } from "@/components/ui/ToastRegion";

export function WaitlistForm() {
  const { notify } = useToast();
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [locality, setLocality] = useState("Vijay Nagar, Indore");
  const [roleType, setRoleType] = useState<"resident" | "rwa_committee" | "hostel_warden" | "student">("resident");
  const [notes, setNotes] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, contact, locality, roleType, notes }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error ?? "Unable to submit request", "error");
        return;
      }
      setSubmitted(true);
      notify(
        data.emailSent
          ? "Request sent! Our pilot operations desk has been emailed to confirm your location."
          : "Added to the Indore pilot waitlist!",
        "success"
      );
    } finally {
      setBusy(false);
    }
  };

  if (submitted) {
    return (
      <div className="rounded-[var(--cc-radius-lg)] border border-[#c3decb] bg-[var(--cc-surface-mint)] p-6 space-y-2">
        <p className="font-semibold text-[var(--cc-green)] inline-flex items-center gap-2">
          <Icon icon={CheckCircle2} size={18} />
          You are on the CartCircle Indore pilot list.
        </p>
        <p className="text-sm text-[var(--cc-ink-muted)]">
          Our community ops team will reach out on <strong>{contact}</strong> when we activate your society gate or hostel wing.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="wl-name" className="block text-sm font-medium text-[var(--cc-ink)]">
            Your name
          </label>
          <input
            id="wl-name"
            type="text"
            required
            minLength={2}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1.5 w-full min-h-12 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor="wl-contact" className="block text-sm font-medium text-[var(--cc-ink)]">
            Phone or email
          </label>
          <input
            id="wl-contact"
            type="text"
            required
            minLength={5}
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            className="mt-1.5 w-full min-h-12 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3.5 text-sm"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="wl-locality" className="block text-sm font-medium text-[var(--cc-ink)]">
            Society / Hostel / Locality
          </label>
          <input
            id="wl-locality"
            type="text"
            required
            value={locality}
            onChange={(e) => setLocality(e.target.value)}
            className="mt-1.5 w-full min-h-12 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3.5 text-sm"
          />
        </div>
        <div>
          <label htmlFor="wl-role" className="block text-sm font-medium text-[var(--cc-ink)]">
            I am a
          </label>
          <select
            id="wl-role"
            value={roleType}
            onChange={(e) => setRoleType(e.target.value as typeof roleType)}
            className="mt-1.5 w-full min-h-12 rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] px-3 text-sm"
          >
            <option value="resident">Apartment resident</option>
            <option value="student">Hostel student</option>
            <option value="rwa_committee">RWA / Society committee</option>
            <option value="hostel_warden">Hostel / PG warden</option>
          </select>
        </div>
      </div>

      <div>
        <label htmlFor="wl-notes" className="block text-sm font-medium text-[var(--cc-ink)]">
          Notes (optional)
        </label>
        <textarea
          id="wl-notes"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Approximate number of flats or hostel rooms..."
          className="mt-1.5 w-full rounded-[var(--cc-radius-md)] border border-[var(--cc-border-strong)] bg-[var(--cc-bg)] p-3 text-sm"
        />
      </div>

      <Button type="submit" variant="primary" size="lg" disabled={busy}>
        {busy ? "Joining pilot..." : "Join pilot waitlist"}
      </Button>
    </form>
  );
}

