import { NextRequest, NextResponse } from "next/server";
import { getActiveUser, getSeededDb } from "@/server/session";
import { handleApiError } from "@/server/http";
import { confirmHandoverMember } from "@/server/services/circle-service";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const db = getSeededDb();
    const user = await getActiveUser(db);
    if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const { id } = await context.params;
    const circle = confirmHandoverMember(db, {
      circleId: id,
      userId: user.id,
    });
    return NextResponse.json({ circle });
  } catch (err) {
    return handleApiError(err);
  }
}

