import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSeededDb } from "@/server/session";
import { handleApiError } from "@/server/http";

const WaitlistSchema = z.object({
  name: z.string().min(2).max(60),
  contact: z.string().min(5).max(80),
  locality: z.string().min(2).max(80),
  roleType: z.enum(["resident", "rwa_committee", "hostel_warden", "student"]),
  notes: z.string().max(400).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const db = getSeededDb();
    const body = WaitlistSchema.parse(await req.json());
    const id = `wl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    db.prepare(
      "INSERT INTO waitlist_leads (id, name, contact, locality, role_type, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).run(
      id,
      body.name.trim(),
      body.contact.trim(),
      body.locality.trim(),
      body.roleType,
      body.notes?.trim() ?? null,
      new Date().toISOString()
    );
    return NextResponse.json({ id, ok: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

