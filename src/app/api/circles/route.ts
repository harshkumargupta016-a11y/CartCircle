import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getActiveUser, getSeededDb } from "@/server/session";
import { handleApiError } from "@/server/http";
import { createCircle, listNearbyCircles } from "@/server/services/circle-service";

const CreateCircleSchema = z.object({
  title: z.string().min(3).max(80),
  locality: z.string().min(2).max(60),
  platform: z.enum(["zepto", "blinkit", "instamart"]),
  thresholdPaise: z.number().int().min(4900).max(100000).optional(),
  windowMinutes: z.number().int().min(5).max(60).optional(),
  radiusMeters: z.number().int().min(100).max(500).optional(),
  womenSafetyOnly: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const db = getSeededDb();
    const user = await getActiveUser(db);
    const sp = req.nextUrl.searchParams;
    const lat = Number(sp.get("lat") ?? user?.lat ?? 22.7532);
    const lng = Number(sp.get("lng") ?? user?.lng ?? 75.8937);
    const radius = Math.min(500, Math.max(100, Number(sp.get("radius") ?? 500)));
    const womenOnly = sp.get("womenOnly") === "true";

    const circles = listNearbyCircles(db, {
      lat,
      lng,
      radiusMeters: radius,
      viewerUserId: user?.id,
      womenSafetyOnly: womenOnly,
    });
    return NextResponse.json({ circles });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = getSeededDb();
    const user = await getActiveUser(db);
    if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const body = CreateCircleSchema.parse(await req.json());
    const circle = createCircle(db, {
      hostUserId: user.id,
      ...body,
    });
    return NextResponse.json({ circle }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

