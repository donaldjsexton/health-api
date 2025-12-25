import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const hasEnvApiKey = Boolean(process.env.DEMOMED_API_KEY);
  return NextResponse.json({ hasApiKey: hasEnvApiKey, hasEnvApiKey });
}
