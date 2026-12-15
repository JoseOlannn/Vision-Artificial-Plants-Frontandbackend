import Image from "next/image";
import Link from "next/link";
import type { Diagnosis } from "../../types/verdia";
import { diagnosisStatus, formatDiagnosisDate } from "../analysis/presentation";

export function DiagnosisList({ diagnoses, emptyMessage = "Todavía no hay análisis para mostrar." }: {
  diagnoses: Diagnosis[];
  emptyMessage?: string;
}) {
  if (!diagnoses.length) return <p className="workspace-empty">{emptyMessage}</p>;
  return (
    <ul className="diagnosis-list">
      {diagnoses.map((diagnosis) => (
        <li key={diagnosis.id}>
          <Link href={`/analysis/${diagnosis.id}`}>
            <span className="diagnosis-thumb" aria-hidden="true">
              {diagnosis.image && <Image src={`/api/diagnoses/${diagnosis.id}/photo?size=thumbnail`} alt="" fill sizes="56px" unoptimized />}
            </span>
            <div className="diagnosis-list-info">
              <strong>Análisis #{diagnosis.id}</strong>
              <span>{formatDiagnosisDate(diagnosis.created_at)}{diagnosis.plot_name && ` · ${diagnosis.plot_name}`}</span>
            </div>
            <span className="diagnosis-status" data-status={diagnosis.validation_status === "unreviewed" ? diagnosis.status : "completed"}>{diagnosisStatus(diagnosis)}</span>
            <span className="list-arrow" aria-hidden="true">↗</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
