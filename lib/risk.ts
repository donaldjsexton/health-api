import type { Alerts, Patient, PatientWithRisk } from "./types";

function isMissing(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

function parseIntStrict(value: unknown): number | null {
  if (isMissing(value)) return null;
  if (typeof value === "number" && Number.isFinite(value) && Number.isInteger(value)) return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    if (!Number.isFinite(n) || !Number.isInteger(n)) return null;
    return n;
  }
  return null;
}

function parseFloatStrict(value: unknown): number | null {
  if (isMissing(value)) return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    if (!Number.isFinite(n)) return null;
    return n;
  }
  return null;
}

export function parseBloodPressure(value: unknown): { systolic: number; diastolic: number } | null {
  if (isMissing(value)) return null;

  // Primary format: "120/80"
  if (typeof value === "string") {
    const text = value.trim();
    if (!text.includes("/")) return null;
    const [sysRaw, diaRaw] = text.split("/", 2).map((p) => p.trim());
    if (!sysRaw || !diaRaw) return null;
    const systolic = parseIntStrict(sysRaw);
    const diastolic = parseIntStrict(diaRaw);
    if (systolic === null || diastolic === null) return null;
    return { systolic, diastolic };
  }

  // Inconsistent API variants: { systolic: 120, diastolic: 80 } or [120, 80]
  if (Array.isArray(value)) {
    if (value.length < 2) return null;
    const systolic = parseIntStrict(value[0]);
    const diastolic = parseIntStrict(value[1]);
    if (systolic === null || diastolic === null) return null;
    return { systolic, diastolic };
  }

  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const systolic = parseIntStrict(obj.systolic ?? obj.sys ?? obj.systole);
    const diastolic = parseIntStrict(obj.diastolic ?? obj.dia ?? obj.diastole);
    if (systolic === null || diastolic === null) return null;
    return { systolic, diastolic };
  }

  return null;
}

export function bloodPressureRisk(bp: unknown): { score: number; invalid: boolean } {
  const parsed = parseBloodPressure(bp);
  if (!parsed) return { score: 0, invalid: true };
  const { systolic, diastolic } = parsed;

  if (systolic >= 140 || diastolic >= 90) return { score: 4, invalid: false };
  if ((systolic >= 130 && systolic <= 139) || (diastolic >= 80 && diastolic <= 89)) return { score: 3, invalid: false };
  if (systolic >= 120 && systolic <= 129 && diastolic < 80) return { score: 2, invalid: false };
  if (systolic < 120 && diastolic < 80) return { score: 1, invalid: false };
  return { score: 0, invalid: true };
}

export function temperatureRisk(temp: unknown): { score: number; invalid: boolean } {
  const value = parseFloatStrict(temp);
  if (value === null) return { score: 0, invalid: true };
  if (value >= 101.0) return { score: 2, invalid: false };
  if (value >= 99.6) return { score: 1, invalid: false };
  return { score: 0, invalid: false };
}

export function ageRisk(age: unknown): { score: number; invalid: boolean } {
  const value = parseIntStrict(age);
  if (value === null || value < 0) return { score: 0, invalid: true };
  if (value > 65) return { score: 2, invalid: false };
  return { score: 1, invalid: false };
}

export function withRisk(patient: Patient): PatientWithRisk {
  const bp = bloodPressureRisk(patient.blood_pressure);
  const temp = temperatureRisk(patient.temperature);
  const age = ageRisk(patient.age);
  const total = bp.score + temp.score + age.score;

  return {
    ...patient,
    _risk: {
      total,
      bp: bp.score,
      temp: temp.score,
      age: age.score,
      bpInvalid: bp.invalid,
      tempInvalid: temp.invalid,
      ageInvalid: age.invalid
    }
  };
}

export function analyzePatients(patients: Patient[]): Alerts {
  const highRisk = new Set<string>();
  const fever = new Set<string>();
  const dataQuality = new Set<string>();

  for (const p of patients) {
    const patientId = typeof p.patient_id === "string" ? p.patient_id.trim() : "";
    if (!patientId) continue;

    const r = withRisk(p)._risk;
    if (r.total >= 4) highRisk.add(patientId);

    const tempValue = parseFloatStrict(p.temperature);
    if (tempValue !== null && tempValue >= 99.6) fever.add(patientId);

    if (r.bpInvalid || r.tempInvalid || r.ageInvalid) dataQuality.add(patientId);
  }

  const toSorted = (s: Set<string>) => Array.from(s).sort();
  return {
    high_risk_patients: toSorted(highRisk),
    fever_patients: toSorted(fever),
    data_quality_issues: toSorted(dataQuality)
  };
}
