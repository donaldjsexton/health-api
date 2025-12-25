import { NextResponse } from "next/server";

import { submitAssessment } from "../../../lib/demomed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const apiKey = process.env.DEMOMED_API_KEY ?? req.headers.get("x-api-key") ?? "";
  if (!apiKey) return NextResponse.json({ error: "Missing x-api-key (or set DEMOMED_API_KEY)" }, { status: 400 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const resp = await submitAssessment({
      apiKey,
      baseUrl: "https://assessment.ksensetech.com",
      body,
      maxAttempts: 8,
      timeoutMs: 15000
    });
    return NextResponse.json(resp);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Submit failed" }, { status: 502 });
  }
}
