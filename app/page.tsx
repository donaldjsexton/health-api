"use client";

import { useEffect, useMemo, useState } from "react";

import { analyzePatients, parseBloodPressure, withRisk } from "../lib/risk";
import type { Alerts, Patient, PatientWithRisk } from "../lib/types";

type LoadState = "idle" | "loading" | "loaded" | "error";
type LoadMode = "page" | "all";
type SortBy = "risk" | "patient_id" | "name" | "age" | "temperature" | "blood_pressure" | "visit_date";
type SortDir = "asc" | "desc";
type Pagination = {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
  hasNext?: boolean;
  hasPrevious?: boolean;
};

export default function HomePage() {
  const [hasApiKey, setHasApiKey] = useState<boolean | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [loadMode, setLoadMode] = useState<LoadMode>("page");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loadedMode, setLoadedMode] = useState<LoadMode | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("risk");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [selectedPatient, setSelectedPatient] = useState<PatientWithRisk | null>(null);
  const [alerts, setAlerts] = useState<Alerts>({
    high_risk_patients: [],
    fever_patients: [],
    data_quality_issues: []
  });
  const [loadState, setLoadState] = useState<LoadState>("idle");
  const [error, setError] = useState<string>("");
  const [submitResult, setSubmitResult] = useState<unknown>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem("demomed_api_key") ?? "";
    if (saved) setApiKey(saved);
  }, []);

  useEffect(() => {
    const key = apiKey.trim();
    if (key) window.localStorage.setItem("demomed_api_key", key);
  }, [apiKey]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/config")
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        setHasApiKey(Boolean((json as any)?.hasApiKey));
      })
      .catch(() => {
        if (cancelled) return;
        setHasApiKey(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setAlerts(analyzePatients(patients));
  }, [patients]);

  const patientsWithRisk: PatientWithRisk[] = useMemo(() => patients.map((p) => withRisk(p)), [patients]); // Array.map

  useEffect(() => {
    if (!selectedPatient) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedPatient(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedPatient]);

  function asFiniteNumber(value: unknown): number | null {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string") {
      const n = Number(value.trim());
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  function patientMatchesQuery(p: PatientWithRisk, query: string): boolean {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const fields = [
      p.patient_id,
      p.name,
      p.gender,
      p.visit_date,
      p.diagnosis,
      p.medications,
      typeof p.age === "string" || typeof p.age === "number" ? String(p.age) : "",
      typeof p.temperature === "string" || typeof p.temperature === "number" ? String(p.temperature) : "",
      typeof p.blood_pressure === "string" ? p.blood_pressure : ""
    ];
    return fields.some((v) => (v ? String(v).toLowerCase().includes(q) : false));
  }

  function compareNullableNumbers(a: number | null, b: number | null): number {
    if (a === null && b === null) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return a - b;
  }

  function compareStrings(a: unknown, b: unknown): number {
    const aa = typeof a === "string" ? a : "";
    const bb = typeof b === "string" ? b : "";
    return aa.localeCompare(bb, undefined, { numeric: true, sensitivity: "base" });
  }

  function comparePatients(a: PatientWithRisk, b: PatientWithRisk): number {
    switch (sortBy) {
      case "risk":
        return b._risk.total - a._risk.total;
      case "patient_id":
        return compareStrings(a.patient_id, b.patient_id);
      case "name":
        return compareStrings(a.name, b.name);
      case "age":
        return compareNullableNumbers(asFiniteNumber(a.age), asFiniteNumber(b.age));
      case "temperature":
        return compareNullableNumbers(asFiniteNumber(a.temperature), asFiniteNumber(b.temperature));
      case "blood_pressure": {
        const ap = parseBloodPressure(a.blood_pressure);
        const bp = parseBloodPressure(b.blood_pressure);
        const av = ap ? ap.systolic * 1000 + ap.diastolic : null;
        const bv = bp ? bp.systolic * 1000 + bp.diastolic : null;
        return compareNullableNumbers(av, bv);
      }
      case "visit_date": {
        const ad = typeof a.visit_date === "string" ? Date.parse(a.visit_date) : NaN;
        const bd = typeof b.visit_date === "string" ? Date.parse(b.visit_date) : NaN;
        const av = Number.isFinite(ad) ? ad : null;
        const bv = Number.isFinite(bd) ? bd : null;
        return compareNullableNumbers(av, bv);
      }
    }
  }

  const visiblePatients: PatientWithRisk[] = useMemo(() => {
    const filtered = searchQuery.trim() ? patientsWithRisk.filter((p) => patientMatchesQuery(p, searchQuery)) : patientsWithRisk;
    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => dir * comparePatients(a, b));
  }, [patientsWithRisk, searchQuery, sortBy, sortDir]);

  async function loadPatients() {
    setError("");
    setSubmitResult(null);
    setLoadState("loading");
    try {
      const qs = new URLSearchParams();
      qs.set("mode", loadMode);
      if (loadMode === "page") qs.set("page", String(page));
      qs.set("limit", String(limit));

      const trimmedKey = apiKey.trim();
      const res = await fetch(`/api/patients?${qs.toString()}`, {
        headers: trimmedKey ? { "x-api-key": trimmedKey } : undefined
      });
      const json = (await res.json()) as any;
      if (!res.ok) throw new Error(json?.error || `Failed: ${res.status}`);
      const data = Array.isArray(json?.data) ? (json.data as Patient[]) : [];
      setPatients(data);
      setPagination((json?.pagination && typeof json.pagination === "object" ? (json.pagination as Pagination) : null) ?? null);
      setLoadedMode(loadMode);
      setLoadState("loaded");
    } catch (e) {
      setLoadState("error");
      setError(e instanceof Error ? e.message : "Failed to load patients");
    }
  }

  async function submitAlerts() {
    setError("");
    setSubmitResult(null);
    try {
      const trimmedKey = apiKey.trim();
      const res = await fetch("/api/submit-assessment", {
        method: "POST",
        headers: { ...(trimmedKey ? { "x-api-key": trimmedKey } : {}), "Content-Type": "application/json" },
        body: JSON.stringify(alerts)
      });
      const json = await res.json();
      if (!res.ok) throw new Error((json as any)?.error || `Failed: ${res.status}`);
      setSubmitResult(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Submit failed");
    }
  }

  const canLoad = (hasApiKey === true || apiKey.trim().length > 0) && loadState !== "loading";
  const canSubmit = (hasApiKey === true || apiKey.trim().length > 0) && patients.length > 0 && loadedMode === "all";
  const hasLoadedAll = loadedMode === "all";

  return (
    <main>
      <section className="card">
        <h2>Data Access</h2>
        <div className="controls">
          <div className="field">
            <label>API key (stored in localStorage; optional if DEMOMED_API_KEY set)</label>
            <input
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={hasApiKey ? "Using DEMOMED_API_KEY on server" : "x-api-key..."}
              disabled={hasApiKey === true}
            />
          </div>

          <div className="field">
            <label>Mode</label>
            <select
              value={loadMode}
              onChange={(e) => {
                const next = e.target.value === "all" ? "all" : "page";
                setLoadMode(next);
                if (next === "page") setPage(1);
              }}
            >
              <option value="page">Single page (fast)</option>
              <option value="all">All patients (required for submission)</option>
            </select>
          </div>

          <div className="field">
            <label>Per-page limit (1–20)</label>
            <input
              type="number"
              min={1}
              max={20}
              value={limit}
              onChange={(e) => setLimit(Math.min(20, Math.max(1, Number(e.target.value))))}
            />
          </div>

          {loadMode === "page" ? (
            <div className="field">
              <label>Page</label>
              <input type="number" min={1} value={page} onChange={(e) => setPage(Math.max(1, Math.floor(Number(e.target.value))))} />
            </div>
          ) : null}

          <div className="actions">
            <button onClick={loadPatients} disabled={!canLoad}>
              {loadState === "loading" ? "Loading…" : loadMode === "all" ? "Load all patients" : "Load page"}
            </button>
            <button className="secondary" onClick={submitAlerts} disabled={!canSubmit}>
              Submit alerts
            </button>
          </div>
        </div>

        {error ? <div className="alert error">{error}</div> : null}
        {hasApiKey !== true && apiKey.trim().length === 0 ? (
          <div className="alert warn">Paste your session API key above (or set DEMOMED_API_KEY in `.env.local`).</div>
        ) : null}
        {!hasLoadedAll && patients.length > 0 ? (
          <div className="alert warn">Alerts are computed from the currently loaded patients. Load “All patients” before submitting.</div>
        ) : null}
      </section>

      <section className="card">
        <h2>Summary</h2>
        <div className="summary">
          <div className="metric">
            <div className="label">Patients loaded</div>
            <div className="value">{patients.length}</div>
          </div>
          <div className="metric">
            <div className="label">High-risk (score ≥ 4)</div>
            <div className="value">{alerts.high_risk_patients.length}</div>
          </div>
          <div className="metric">
            <div className="label">Fever (temp ≥ 99.6°F)</div>
            <div className="value">{alerts.fever_patients.length}</div>
          </div>
          <div className="metric">
            <div className="label">Data quality issues</div>
            <div className="value">{alerts.data_quality_issues.length}</div>
          </div>
        </div>
        {pagination ? (
          <div className="meta">
            Page {pagination.page ?? page}
            {typeof pagination.totalPages === "number" ? ` of ${pagination.totalPages}` : ""}
            {typeof pagination.total === "number" ? ` · Total ${pagination.total}` : ""}
          </div>
        ) : null}
      </section>

      <div className="grid">
        <section className="card">
          <h2>Alerts</h2>
          <div className="stack">
            <div className="field">
              <label>High-risk patient IDs</label>
              <textarea readOnly value={alerts.high_risk_patients.join(", ")} placeholder="—" />
            </div>
            <div className="field">
              <label>Fever patient IDs</label>
              <textarea readOnly value={alerts.fever_patients.join(", ")} placeholder="—" />
            </div>
            <div className="field">
              <label>Data quality issue IDs</label>
              <textarea readOnly value={alerts.data_quality_issues.join(", ")} placeholder="—" />
            </div>
          </div>

          {submitResult ? (
            <div className="stack">
              <div className="field">
                <label>Submission response</label>
                <pre className="pre">{JSON.stringify(submitResult, null, 2)}</pre>
              </div>
            </div>
          ) : null}
        </section>

        <section className="card">
          <h2>Patients</h2>
          <div className="tableControls">
            <div className="field">
              <label>Search</label>
              <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="ID, name, diagnosis, meds…" />
            </div>
            <div className="field">
              <label>Sort</label>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)}>
                <option value="risk">Risk (total)</option>
                <option value="patient_id">Patient ID</option>
                <option value="name">Name</option>
                <option value="age">Age</option>
                <option value="temperature">Temperature</option>
                <option value="blood_pressure">Blood pressure</option>
                <option value="visit_date">Visit date</option>
              </select>
            </div>
            <div className="field">
              <label>Direction</label>
              <select value={sortDir} onChange={(e) => setSortDir(e.target.value === "asc" ? "asc" : "desc")}>
                <option value="desc">Desc</option>
                <option value="asc">Asc</option>
              </select>
            </div>
          </div>
          <div className="tableMeta">
            Showing {visiblePatients.length} of {patientsWithRisk.length}
          </div>
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Temp</th>
                <th>BP</th>
                <th>Age</th>
                <th>Total</th>
                <th>Flags</th>
              </tr>
            </thead>
            <tbody>
              {visiblePatients.map((p, idx) => {
                const id = typeof p.patient_id === "string" ? p.patient_id : "";
                const r = p._risk;
                const isHigh = r.total >= 4;
                const tempValue = asFiniteNumber(p.temperature);
                const isFever = tempValue !== null && tempValue >= 99.6;
                const hasDQ = r.bpInvalid || r.tempInvalid || r.ageInvalid;
                return (
                  <tr
                    key={id || idx}
                    className="clickable"
                    tabIndex={0}
                    role="button"
                    onClick={() => setSelectedPatient(p)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedPatient(p);
                      }
                    }}
                  >
                    <td>{id || "—"}</td>
                    <td>{String(p.temperature ?? "—")}</td>
                    <td>{String(p.blood_pressure ?? "—")}</td>
                    <td>{String(p.age ?? "—")}</td>
                    <td>{r.total}</td>
                    <td>
                      {isHigh ? <span className="badge danger">High</span> : null}
                      {isFever ? <span className="badge warn">Fever</span> : null}
                      {hasDQ ? <span className="badge info">Data</span> : null}
                      {!isHigh && !isFever && !hasDQ ? <span className="muted">—</span> : null}
                    </td>
                  </tr>
                );
              })}
              {visiblePatients.length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted">
                    {patientsWithRisk.length === 0 ? "No patients loaded yet." : "No matching patients."}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </section>
      </div>

      {selectedPatient ? (
        <div className="modalOverlay" role="dialog" aria-modal="true" onMouseDown={() => setSelectedPatient(null)}>
          <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
            <div className="modalHeader">
              <h3>
                Patient {typeof selectedPatient.patient_id === "string" && selectedPatient.patient_id.trim() ? selectedPatient.patient_id : "—"}
              </h3>
              <button type="button" className="secondary" onClick={() => setSelectedPatient(null)}>
                Close
              </button>
            </div>

            <div className="kv">
              <div className="k">Name</div>
              <div className="v">{String(selectedPatient.name ?? "—")}</div>
              <div className="k">Gender</div>
              <div className="v">{String(selectedPatient.gender ?? "—")}</div>
              <div className="k">Age</div>
              <div className="v">{String(selectedPatient.age ?? "—")}</div>
              <div className="k">Visit date</div>
              <div className="v">{String(selectedPatient.visit_date ?? "—")}</div>
              <div className="k">Vitals</div>
              <div className="v">
                Temp {String(selectedPatient.temperature ?? "—")} · BP {String(selectedPatient.blood_pressure ?? "—")}
              </div>
              <div className="k">Risk</div>
              <div className="v">
                Total {selectedPatient._risk.total} (BP {selectedPatient._risk.bp}, Temp {selectedPatient._risk.temp}, Age {selectedPatient._risk.age})
              </div>
              <div className="k">Diagnosis</div>
              <div className="v">{String(selectedPatient.diagnosis ?? "—")}</div>
              <div className="k">Medications</div>
              <div className="v">{String(selectedPatient.medications ?? "—")}</div>
            </div>

            <div className="stack" style={{ marginTop: 12 }}>
              <div className="field">
                <label>Raw record</label>
                <pre className="pre">{JSON.stringify(selectedPatient, null, 2)}</pre>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
