import { NextResponse } from "next/server";

import { fetchAllPatients, fetchPatientsPage } from "../../../lib/demomed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const apiKey = process.env.DEMOMED_API_KEY ?? req.headers.get("x-api-key") ?? "";
  if (!apiKey) return NextResponse.json({ error: "Missing x-api-key (or set DEMOMED_API_KEY)" }, { status: 400 });

  const url = new URL(req.url);
  const mode = (url.searchParams.get("mode") ?? "all").toLowerCase();
  const pageRaw = url.searchParams.get("page") ?? "1";
  const limitRaw = url.searchParams.get("limit") ?? "5";
  const page = Math.max(1, Math.floor(Number(pageRaw)));
  const limit = Math.min(20, Math.max(1, Number(limitRaw)));
  const maxPatientsRaw = url.searchParams.get("maxPatients");
  const maxPatients = maxPatientsRaw ? Math.max(1, Math.floor(Number(maxPatientsRaw))) : undefined;

  try {
    if (mode === "page") {
      const resp = await fetchPatientsPage({
        apiKey,
        baseUrl: "https://assessment.ksensetech.com",
        page,
        limit,
        maxAttempts: 8,
        timeoutMs: 15000
      });
      return NextResponse.json({ data: resp.data, pagination: resp.pagination, count: resp.data.length });
    }

    const patients = await fetchAllPatients({
      apiKey,
      baseUrl: "https://assessment.ksensetech.com",
      limit,
      maxAttempts: 8,
      maxPatients,
      minPageDelayMs: 120,
      timeoutMs: 15000
    });
    return NextResponse.json({ data: patients, count: patients.length });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Request failed" }, { status: 502 });
  }
}
