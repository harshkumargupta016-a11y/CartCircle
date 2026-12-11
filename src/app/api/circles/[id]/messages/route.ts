import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getActiveUser, getSeededDb } from "@/server/session";
import { handleApiError } from "@/server/http";
import { postCircleMessage } from "@/server/services/circle-service";

const MessageSchema = z.object({
  body: z.string().min(1).max(280),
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
    const body = MessageSchema.parse(await req.json());
    const message = postCircleMessage(db, {
      circleId: id,
      userId: user.id,
      body: body.body,
    });
    return NextResponse.json({ message }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

