import { NextResponse } from "next/server";
import { InsufficientBalanceError, FreePlanError } from "@/lib/balance-guard";

export function handleAIError(error: unknown, context: string) {
  console.error(`${context} error:`, error);
  const message = error instanceof Error ? error.message : "Unbekannter Fehler";

  if (error instanceof FreePlanError) {
    return NextResponse.json(
      {
        error: "Dein aktueller Plan enthält keine KI-Credits. Bitte upgrade deinen Plan.",
        code: "FREE_PLAN",
      },
      { status: 402 }
    );
  }
  if (error instanceof InsufficientBalanceError) {
    return NextResponse.json(
      {
        error: "Nicht genügend Credits. Bitte lade dein Credit-Konto auf, um fortzufahren.",
        code: "INSUFFICIENT_BALANCE",
        balanceCents: error.balanceCents,
        requiredCents: error.requiredCents,
      },
      { status: 402 }
    );
  }
  if (message.includes("Insufficient balance")) {
    return NextResponse.json(
      {
        error: "Nicht genügend Credits. Bitte lade dein Credit-Konto auf, um fortzufahren.",
        code: "INSUFFICIENT_BALANCE",
      },
      { status: 402 }
    );
  }
  if (message.includes("insufficient_quota") || message.includes("exceeded your current quota")) {
    return NextResponse.json(
      { error: "Deine KI-Credits sind aufgebraucht. Bitte lade dein Credit-Konto auf." },
      { status: 402 }
    );
  }
  if (message.includes("invalid_api_key") || message.includes("Incorrect API key")) {
    return NextResponse.json(
      { error: "Der API Key ist ungültig. Bitte überprüfe deinen Key in den Einstellungen." },
      { status: 401 }
    );
  }
  if (message.includes("Kein OpenAI API Key") || message.includes("Kein Manus API Key")) {
    return NextResponse.json(
      { error: "Kein API Key hinterlegt. Gehe zu Einstellungen und trage deinen Key ein." },
      { status: 400 }
    );
  }
  if (message.includes("model_not_found") || message.includes("does not exist") || message.includes("was not found")) {
    return NextResponse.json(
      { error: `KI-Modell nicht verfügbar. Technischer Fehler: ${message.substring(0, 200)}` },
      { status: 400 }
    );
  }

  return NextResponse.json(
    { error: `Fehler bei ${context}: ${message}` },
    { status: 500 }
  );
}
