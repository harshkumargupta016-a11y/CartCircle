import { NextRequest, NextResponse } from "next/server";
import { getActiveUser, getSeededDb } from "@/server/session";
import { handleApiError } from "@/server/http";
import { getCircleDetail } from "@/server/services/circle-service";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const db = getSeededDb();
    const user = await getActiveUser(db);
    const { id } = await context.params;
    const circle = getCircleDetail(db, id, user?.id);
    return NextResponse.json({ circle });
  } catch (err) {
    return handleApiError(err);
  }
}

