export type Patient = {
  patient_id?: string;
  name?: string;
  age?: unknown;
  gender?: string;
  blood_pressure?: unknown;
  temperature?: unknown;
  visit_date?: string;
  diagnosis?: string;
  medications?: string;
  [key: string]: unknown;
};

export type Alerts = {
  high_risk_patients: string[];
  fever_patients: string[];
  data_quality_issues: string[];
};

export type PatientWithRisk = Patient & {
  _risk: {
    total: number;
    bp: number;
    temp: number;
    age: number;
    bpInvalid: boolean;
    tempInvalid: boolean;
    ageInvalid: boolean;
  };
};

