import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getActiveUser, getSeededDb } from "@/server/session";
import { handleApiError } from "@/server/http";
import { runInTransaction } from "@/db/local-db";

const ReportSchema = z.object({
  kind: z.enum(["sos", "report", "block"]),
  circleId: z.string().nullable().optional(),
  targetUserId: z.string().nullable().optional(),
  reason: z.string().min(3).max(300),
});

export async function GET() {
  try {
    const db = getSeededDb();
    const reports = db
      .prepare(
        `SELECT sr.*, u1.first_name AS reporter_name, u2.first_name AS target_name
         FROM safety_reports sr
         JOIN users u1 ON u1.id = sr.reporter_user_id
         LEFT JOIN users u2 ON u2.id = sr.target_user_id
         ORDER BY sr.created_at DESC LIMIT 50`
      )
      .all();

    const circles = db
      .prepare(
        `SELECT c.id, c.title, c.locality, c.platform, c.status, c.threshold_paise, c.closes_at, u.first_name AS host_name
         FROM circles c JOIN users u ON u.id = c.host_id
         ORDER BY c.created_at DESC LIMIT 30`
      )
      .all();

    const flaggedUsers = db
      .prepare(
        "SELECT id, first_name, locality, trust_score, strikes FROM users WHERE deleted_at IS NULL AND (strikes > 0 OR trust_score < 92)"
      )
      .all();

    return NextResponse.json({ reports, circles, flaggedUsers });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = getSeededDb();
    const user = await getActiveUser(db);
    if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const body = ReportSchema.parse(await req.json());
    const id = `sr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    runInTransaction(db, () => {
      db.prepare(
        `INSERT INTO safety_reports (id, reporter_user_id, target_user_id, circle_id, kind, reason, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`
      ).run(
        id,
        user.id,
        body.targetUserId ?? null,
        body.circleId ?? null,
        body.kind,
        body.reason.trim(),
        new Date().toISOString()
      );

      if (body.targetUserId && (body.kind === "report" || body.kind === "sos")) {
        db.prepare(
          "UPDATE users SET strikes = strikes + 1, trust_score = MAX(10, trust_score - 8) WHERE id = ?"
        ).run(body.targetUserId);
      }
    });

    return NextResponse.json({ id, ok: true }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

