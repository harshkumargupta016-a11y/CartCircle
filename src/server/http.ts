import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { DomainRuleError } from "./services/circle-service";
import { InvalidStateTransitionError } from "@/domain/state-machine";
import { InsufficientBalanceError } from "./services/wallet-service";

export function handleApiError(err: unknown) {
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: err.errors[0]?.message ?? "Invalid request input." },
      { status: 400 }
    );
  }
  if (err instanceof DomainRuleError) {
    return NextResponse.json({ error: err.message }, { status: err.statusCode });
  }
  if (err instanceof InvalidStateTransitionError) {
    return NextResponse.json({ error: err.message }, { status: 409 });
  }
  if (err instanceof InsufficientBalanceError) {
    return NextResponse.json({ error: err.message }, { status: 402 });
  }
  console.error("Unhandled API error:", err);
  return NextResponse.json({ error: "Something went wrong. Please retry." }, { status: 500 });
}

