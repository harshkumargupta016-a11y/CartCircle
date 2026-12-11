import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getActiveUser, getSeededDb } from "@/server/session";
import { handleApiError } from "@/server/http";
import { checkInReady } from "@/server/services/circle-service";

const CheckInSchema = z.object({
  method: z.enum(["gps", "manual"]),
  lat: z.number().optional(),
  lng: z.number().optional(),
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
    const body = CheckInSchema.parse(await req.json());
    const circle = checkInReady(db, {
      circleId: id,
      userId: user.id,
      method: body.method,
      lat: body.lat,
      lng: body.lng,
    });
    return NextResponse.json({ circle });
  } catch (err) {
    return handleApiError(err);
  }
}

