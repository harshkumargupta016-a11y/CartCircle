import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getActiveUser, getSeededDb } from "@/server/session";
import { handleApiError } from "@/server/http";
import { cancelBasketItem } from "@/server/services/circle-service";

const CancelSchema = z.object({
  basketItemId: z.string().min(2),
  idempotencyKey: z.string().min(4),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const db = getSeededDb();
    const user = await getActiveUser(db);
    if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const { id } = await context.params;
    const body = CancelSchema.parse(await req.json());
    const circle = cancelBasketItem(db, {
      circleId: id,
      basketItemId: body.basketItemId,
      userId: user.id,
      idempotencyKey: body.idempotencyKey,
    });
    return NextResponse.json({ circle });
  } catch (err) {
    return handleApiError(err);
  }
}

