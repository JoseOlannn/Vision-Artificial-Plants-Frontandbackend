import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "../../../../components/forms/action-form";
import { submitFeedback } from "../../../../features/analysis/actions";
import { diagnosisStatus, formatDiagnosisDate, formatLabel } from "../../../../features/analysis/presentation";
import { authorizedFetch } from "../../../../services/django";
import type { Diagnosis } from "../../../../types/verdia";

export default async function AnalysisPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d{0,15}$/.test(id)) notFound();
  const response = await authorizedFetch(`/diagnoses/${id}`);
  if (response.status === 404) notFound();
  if (!response.ok) return <p role="alert">El detalle del análisis no está disponible. Intenta de nuevo.</p>;
  const diagnosis: Diagnosis = await response.json();
  const validated = diagnosis.validation_status !== "unreviewed";
  const summary = {
    pending_model: "La foto está guardada. El modelo todavía no está disponible.",
    failed: "La foto está guardada. Ocurrió un error al procesarla.",
    needs_review: validated
      ? "Un especialista revisó este análisis."
      : "La clasificación necesita revisión antes de usarla para tomar decisiones.",
    completed: "La clasificación visual preliminar está disponible.",
  }[diagnosis.status];

  return (
    <>
      <Link href="/history" className="text-link workspace-back">← Historial</Link>
      <div className="workspace-heading">
        <div><h1>Análisis #{diagnosis.id}</h1><p className="workspace-intro">{formatDiagnosisDate(diagnosis.created_at)}</p></div>
        <span className="diagnosis-status" data-status={diagnosis.status}>{diagnosisStatus(diagnosis)}</span>
      </div>
      <div className="analysis-grid">
        <div className="analysis-photo">
          <Image src={`/api/diagnoses/${id}/photo`} alt="Foto del cultivo enviada para este análisis" fill
            sizes="(max-width: 760px) 100vw, 55vw" unoptimized />
        </div>
        <section className="workspace-panel" aria-labelledby="result-title">
          <h2 id="result-title">Resultado</h2>
          <p>{summary}</p>
          <dl className="diagnosis-meta">
            {diagnosis.predicted_label && <div><dt>Clasificación del modelo</dt><dd>{formatLabel(diagnosis.predicted_label)}</dd></div>}
            {diagnosis.confidence !== null && !diagnosis.model_is_smoke && (
              <div><dt>Confianza del modelo</dt><dd>{Math.round(diagnosis.confidence * 100)} %</dd></div>
            )}
            {diagnosis.plot_name && <div><dt>Parcela</dt><dd>{diagnosis.plot_name}</dd></div>}
            {diagnosis.model_run && <div><dt>Versión del modelo</dt><dd>{diagnosis.model_run}</dd></div>}
          </dl>
          {diagnosis.model_is_smoke && <p className="analysis-note">Este resultado proviene de un modelo de prueba.</p>}
          <p className="analysis-note">{diagnosis.disclaimer}</p>
          <Link className="text-link" href={`/analysis/${id}/recommendations`}>Orientación agronómica <span aria-hidden="true">↗</span></Link>
        </section>
      </div>
      {diagnosis.predicted_label && (
        <section className="workspace-panel workspace-panel-narrow feedback-panel" aria-labelledby="feedback-title">
          <h2 id="feedback-title">Tu observación</h2>
          <ActionForm action={submitFeedback.bind(null, diagnosis.id)} submit="Enviar observación" waiting="Enviando…" oneTime>
            <label>¿La clasificación coincide con lo que observaste?
              <select name="is_correct" defaultValue="" required>
                <option value="" disabled>Elige una opción</option>
                <option value="yes">Sí</option>
                <option value="no">No</option>
              </select>
            </label>
            <label>Comentarios (opcional)<textarea name="comment" rows={3} maxLength={2000} /></label>
          </ActionForm>
        </section>
      )}
    </>
  );
}
