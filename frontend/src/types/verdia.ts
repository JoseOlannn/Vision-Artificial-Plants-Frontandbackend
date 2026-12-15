export type Account = {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  role: "productor" | "experto" | "admin";
};

export type DiagnosisStatus = "pending_model" | "completed" | "needs_review" | "failed";

export type Diagnosis = {
  id: number;
  image: string | null;
  plot_name: string | null;
  status: DiagnosisStatus;
  predicted_label: string | null;
  final_condition: number | null;
  confidence: number | null;
  model_is_smoke: boolean;
  model_run: string;
  error_message: string;
  created_at: string;
  validation_status: "unreviewed" | "confirmed" | "corrected";
  disclaimer: string;
};

export type DiagnosisPage = {
  count: number;
  page: number;
  page_size: number;
  results: Diagnosis[];
};

export type DiagnosisSummary = {
  total: number;
  completed: number;
  needs_review: number;
  pending_model: number;
  active_weeks: number;
  weeks: { week: string; count: number }[];
};

export type Plot = { id: number; name: string };

export type FormMessage = { message: string; success?: boolean };
