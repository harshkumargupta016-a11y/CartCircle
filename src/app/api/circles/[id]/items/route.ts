import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getActiveUser, getSeededDb } from "@/server/session";
import { handleApiError } from "@/server/http";
import { addItemToCircle } from "@/server/services/circle-service";

const AddItemSchema = z.object({
  catalogItemId: z.string().min(2),
  qty: z.number().int().min(1).max(10).default(1),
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
    const body = AddItemSchema.parse(await req.json());
    const circle = addItemToCircle(db, {
      circleId: id,
      userId: user.id,
      catalogItemId: body.catalogItemId,
      qty: body.qty,
      idempotencyKey: body.idempotencyKey,
    });
    return NextResponse.json({ circle });
  } catch (err) {
    return handleApiError(err);
  }
}

