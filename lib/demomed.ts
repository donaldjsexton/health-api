import type { Patient } from "./types";

const TRANSIENT_STATUS = new Set([429, 500, 502, 503, 504]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(value: string | null): number | null {
  if (!value) return null;
  const n = Number(value.trim());
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(8000, n * 1000);
}

async function requestJson(url: string, init: RequestInit, maxAttempts: number, timeoutMs: number): Promise<unknown> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { cache: "no-store", ...init, signal: controller.signal });
      if (!res.ok) {
        const retryAfter = parseRetryAfterMs(res.headers.get("Retry-After"));
        if (TRANSIENT_STATUS.has(res.status) && attempt < maxAttempts) {
          const baseUnit = res.status === 429 ? 1000 : 500;
          const base = Math.min(8000, baseUnit * 2 ** (attempt - 1));
          const jitter = Math.random() * 0.3 * base;
          await sleep(retryAfter ?? base + jitter);
          continue;
        }
        const text = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status}: ${text || res.statusText}`);
      }
      return await res.json();
    } catch (e) {
      lastError = e;
      if (attempt >= maxAttempts) throw e;
      const isAbort = e instanceof Error && (e.name === "AbortError" || /aborted/i.test(e.message));
      const base = Math.min(8000, 600 * 2 ** (attempt - 1));
      const jitter = Math.random() * 0.3 * base;
      await sleep((isAbort ? base + 500 : base) + jitter);
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Request failed");
}

export type PatientsPage = {
  data: Patient[];
  pagination:
    | {
        page?: number;
        limit?: number;
        total?: number;
        totalPages?: number;
        hasNext?: boolean;
        hasPrevious?: boolean;
      }
    | null;
};

export async function fetchPatientsPage(opts: {
  apiKey: string;
  baseUrl: string;
  page: number;
  limit: number;
  maxAttempts: number;
  timeoutMs?: number;
}): Promise<PatientsPage> {
  const timeoutMs = Number.isFinite(opts.timeoutMs) ? Math.max(1000, Number(opts.timeoutMs)) : 15000;
  const url = new URL("/api/patients", opts.baseUrl);
  url.searchParams.set("page", String(opts.page));
  url.searchParams.set("limit", String(opts.limit));

  const json = await requestJson(
    url.toString(),
    {
      method: "GET",
      headers: { "x-api-key": opts.apiKey }
    },
    opts.maxAttempts,
    timeoutMs
  );

  if (Array.isArray(json)) {
    return {
      data: json.filter((x) => x && typeof x === "object").map((x) => x as Patient),
      pagination: null
    };
  }

  if (!json || typeof json !== "object") return { data: [], pagination: null };
  const obj = json as Record<string, unknown>;
  const dataRaw = (obj.data ?? obj.patients) as unknown;
  const paginationRaw = (obj.pagination ?? null) as unknown;

  const data = Array.isArray(dataRaw) ? dataRaw.filter((x) => x && typeof x === "object").map((x) => x as Patient) : [];
  const pagination =
    paginationRaw && typeof paginationRaw === "object"
      ? {
          page: Number.isFinite(Number((paginationRaw as any).page)) ? Number((paginationRaw as any).page) : undefined,
          limit: Number.isFinite(Number((paginationRaw as any).limit)) ? Number((paginationRaw as any).limit) : undefined,
          total: Number.isFinite(Number((paginationRaw as any).total)) ? Number((paginationRaw as any).total) : undefined,
          totalPages: Number.isFinite(Number((paginationRaw as any).totalPages))
            ? Number((paginationRaw as any).totalPages)
            : undefined,
          hasNext: typeof (paginationRaw as any).hasNext === "boolean" ? (paginationRaw as any).hasNext : undefined,
          hasPrevious: typeof (paginationRaw as any).hasPrevious === "boolean" ? (paginationRaw as any).hasPrevious : undefined
        }
      : null;

  return { data, pagination };
}

export async function fetchAllPatients(opts: {
  apiKey: string;
  baseUrl: string;
  limit: number;
  maxAttempts: number;
  maxPatients?: number;
  minPageDelayMs?: number;
  timeoutMs?: number;
}): Promise<Patient[]> {
  const patients: Patient[] = [];
  let page = 1;
  const maxPatients = Number.isFinite(opts.maxPatients) ? Math.max(1, Number(opts.maxPatients)) : null;
  const minPageDelayMs = Number.isFinite(opts.minPageDelayMs) ? Math.max(0, Number(opts.minPageDelayMs)) : 100;
  const timeoutMs = Number.isFinite(opts.timeoutMs) ? Math.max(1000, Number(opts.timeoutMs)) : 15000;

  while (true) {
    const url = new URL("/api/patients", opts.baseUrl);
    url.searchParams.set("page", String(page));
    url.searchParams.set("limit", String(opts.limit));

    const json = await requestJson(
      url.toString(),
      {
        method: "GET",
        headers: { "x-api-key": opts.apiKey }
      },
      opts.maxAttempts,
      timeoutMs
    );

    if (Array.isArray(json)) {
      for (const item of json) if (item && typeof item === "object") patients.push(item as Patient);
      break;
    }

    if (!json || typeof json !== "object") break;
    const obj = json as Record<string, unknown>;
    const data = (obj.data ?? obj.patients) as unknown;
    const pagination = (obj.pagination ?? null) as unknown;
    const pageCountBefore = patients.length;

    if (Array.isArray(data)) {
      for (const item of data) {
        if (item && typeof item === "object") patients.push(item as Patient);
        if (maxPatients !== null && patients.length >= maxPatients) break;
      }
    }
    const pageAdded = patients.length - pageCountBefore;

    const hasNext = typeof (pagination as any)?.hasNext === "boolean" ? (pagination as any).hasNext : null;
    const totalPages = Number.isFinite(Number((pagination as any)?.totalPages)) ? Number((pagination as any).totalPages) : null;

    if (maxPatients !== null && patients.length >= maxPatients) break;
    if (hasNext === false) break;
    if (totalPages !== null && page >= totalPages) break;
    if (!pagination) {
      if (pageAdded === 0) break;
      if (pageAdded < opts.limit) break;
    }

    page += 1;
    if (page > 200) break;

    const jitter = Math.random() * 0.25 * minPageDelayMs;
    await sleep(minPageDelayMs + jitter);
  }

  return patients;
}

export async function submitAssessment(opts: {
  apiKey: string;
  baseUrl: string;
  body: unknown;
  maxAttempts: number;
  timeoutMs?: number;
}): Promise<unknown> {
  const url = new URL("/api/submit-assessment", opts.baseUrl);
  const timeoutMs = Number.isFinite(opts.timeoutMs) ? Math.max(1000, Number(opts.timeoutMs)) : 15000;
  return requestJson(
    url.toString(),
    {
      method: "POST",
      headers: { "x-api-key": opts.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify(opts.body)
    },
    opts.maxAttempts,
    timeoutMs
  );
}
