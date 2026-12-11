import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getActiveUser, getSeededDb } from "@/server/session";
import { handleApiError } from "@/server/http";
import { getUserWalletSummary, topupWalletSandbox } from "@/server/services/wallet-service";

const TopupSchema = z.object({
  amountPaise: z.number().int().min(1000).max(500000),
  upiHandle: z.string().min(4).max(60),
  idempotencyKey: z.string().min(4),
});

export async function GET() {
  try {
    const db = getSeededDb();
    const user = await getActiveUser(db);
    if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const wallet = getUserWalletSummary(db, user.id);
    return NextResponse.json({ wallet });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const db = getSeededDb();
    const user = await getActiveUser(db);
    if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

    const body = TopupSchema.parse(await req.json());
    const result = await topupWalletSandbox(db, {
      userId: user.id,
      amountPaise: body.amountPaise,
      upiHandle: body.upiHandle,
      idempotencyKey: body.idempotencyKey,
    });
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}

