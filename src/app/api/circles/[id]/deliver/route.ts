import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getActiveUser, getSeededDb } from "@/server/session";
import { handleApiError } from "@/server/http";
import { uploadBillAndMarkReceived } from "@/server/services/circle-service";

const DeliverSchema = z.object({
  billImageDataUrl: z.string().min(5),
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
    const body = DeliverSchema.parse(await req.json());
    const circle = await uploadBillAndMarkReceived(db, {
      circleId: id,
      hostUserId: user.id,
      billImageDataUrl: body.billImageDataUrl,
    });
    return NextResponse.json({ circle });
  } catch (err) {
    return handleApiError(err);
  }
}

