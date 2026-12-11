import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getActiveUser, getSeededDb } from "@/server/session";
import { handleApiError } from "@/server/http";
import { claimTakeoverOffer } from "@/server/services/circle-service";

const TakeoverSchema = z.object({
  offerId: z.string().min(2),
  idempotencyKey: z.string().min(4),
});

export async function POST(req: NextRequest) {
  try {
    const db = getSeededDb();
    const user = await getActiveUser(db);
    if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const body = TakeoverSchema.parse(await req.json());
    const circle = claimTakeoverOffer(db, {
      offerId: body.offerId,
      claimerUserId: user.id,
      idempotencyKey: body.idempotencyKey,
    });
    return NextResponse.json({ circle });
  } catch (err) {
    return handleApiError(err);
  }
}

