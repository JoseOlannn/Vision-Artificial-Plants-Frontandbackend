import Link from "next/link";
import type { Diagnosis } from "../../types/verdia";
import { diagnosisStatus, formatDiagnosisDate } from "../analysis/presentation";

export function DiagnosisList({ diagnoses }: { diagnoses: Diagnosis[] }) {
  if (!diagnoses.length) return <p className="workspace-empty">Todavía no hay análisis para mostrar.</p>;
  return (
    <ul className="diagnosis-list">
      {diagnoses.map((diagnosis) => (
        <li key={diagnosis.id}>
          <Link href={`/analysis/${diagnosis.id}`}>
            <div>
              <strong>Análisis #{diagnosis.id}</strong>
              <span>{formatDiagnosisDate(diagnosis.created_at)}{diagnosis.plot_name && ` · ${diagnosis.plot_name}`}</span>
            </div>
            <span className="diagnosis-status" data-status={diagnosis.status}>{diagnosisStatus(diagnosis)}</span>
            <span className="list-arrow" aria-hidden="true">↗</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
