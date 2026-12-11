import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getActiveUser, getSeededDb } from "@/server/session";
import { handleApiError } from "@/server/http";
import { raiseDispute, resolveDispute } from "@/server/services/circle-service";

const RaiseSchema = z.object({
  action: z.literal("raise"),
  circleId: z.string().min(2),
  basketItemId: z.string().nullable().optional(),
  reason: z.string().min(5).max(400),
  photoDataUrl: z.string().nullable().optional(),
});

const ResolveSchema = z.object({
  action: z.literal("resolve"),
  disputeId: z.string().min(2),
  resolution: z.enum(["resolved_refund", "dismissed"]),
  resolutionNote: z.string().min(3).max(300),
});

const DisputePostSchema = z.discriminatedUnion("action", [RaiseSchema, ResolveSchema]);

export async function GET() {
  try {
    const db = getSeededDb();
    const user = await getActiveUser(db);

    const disputes = db
      .prepare(
        `SELECT d.*, c.title AS circle_title, u.first_name AS raised_by_name, bi.name AS item_name
         FROM disputes d
         JOIN circles c ON c.id = d.circle_id
         JOIN users u ON u.id = d.raised_by_user_id
         LEFT JOIN basket_items bi ON bi.id = d.basket_item_id
         ORDER BY d.created_at DESC`
      )
      .all();

    const myConfirmingCircles = user
      ? db
          .prepare(
            `SELECT c.id, c.title, c.status
             FROM circles c
             JOIN circle_members cm ON cm.circle_id = c.id
             WHERE cm.user_id = ? AND c.status IN ('ORDERED', 'DELIVERED', 'CONFIRMING')`
          )
          .all(user.id)
      : [];

    const myItems = user
      ? db
          .prepare(
            `SELECT bi.id, bi.circle_id, bi.name, bi.qty, bi.unit_price_paise
             FROM basket_items bi
             WHERE bi.member_id = ? AND bi.status IN ('active', 'claimed')`
          )
          .all(user.id)
      : [];

    return NextResponse.json({ disputes, myConfirmingCircles, myItems });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = getSeededDb();
    const user = await getActiveUser(db);
    if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const body = DisputePostSchema.parse(await req.json());
    if (body.action === "raise") {
      const disputeId = raiseDispute(db, {
        circleId: body.circleId,
        basketItemId: body.basketItemId ?? null,
        userId: user.id,
        reason: body.reason,
        photoDataUrl: body.photoDataUrl ?? null,
      });
      return NextResponse.json({ disputeId }, { status: 201 });
    } else {
      const res = resolveDispute(db, {
        disputeId: body.disputeId,
        resolution: body.resolution,
        resolutionNote: body.resolutionNote,
      });
      return NextResponse.json(res);
    }
  } catch (err) {
    return handleApiError(err);
  }
}

