import Link from "next/link";
import { activityPeriods, WeeklyActivity } from "../../../features/dashboard/weekly-activity";
import { DiagnosisList } from "../../../features/history/diagnosis-list";
import { authorizedFetch, getAccount } from "../../../services/django";
import type { DiagnosisPage, DiagnosisSummary } from "../../../types/verdia";

const counter = new Intl.NumberFormat("es-MX");

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ semanas?: string | string[] }> }) {
  const account = await getAccount();
  if (!account) return null;
  const { semanas } = await searchParams;
  const period = activityPeriods.find((item) => item === semanas) ?? "8";
  const [historyResponse, summaryResponse] = await Promise.all([
    authorizedFetch("/diagnoses?page_size=4"),
    authorizedFetch(`/diagnoses/summary?weeks=${period}`),
  ]);
  const history: DiagnosisPage | null = historyResponse.ok ? await historyResponse.json() : null;
  const summary: DiagnosisSummary | null = summaryResponse.ok ? await summaryResponse.json() : null;
  const empty = (summary?.total ?? history?.count) === 0;

  return (
    <>
      <div className="workspace-heading">
        <div>
          <h1>{account.first_name ? `Hola, ${account.first_name}.` : "Tu panel de campo"}</h1>
          <p className="workspace-intro">Consulta tus análisis y el estado de tus últimas fotos.</p>
        </div>
        {!empty && <Link href="/analysis/new" className="button-primary">Analizar una foto <span aria-hidden="true">↗</span></Link>}
      </div>
      {empty ? (
        <section className="workspace-panel dashboard-first" aria-labelledby="first-analysis">
          <div>
            <h2 id="first-analysis">Analiza tu primera foto</h2>
            <p>Enfoca una hoja, tallo o fruto y procura que se vea bien iluminado.</p>
            <Link href="/analysis/new" className="button-primary">Analizar una foto <span aria-hidden="true">↗</span></Link>
          </div>
        </section>
      ) : <>
        {summary ? (
          <section aria-label="Resumen de análisis" className="dashboard-summary-section">
            <dl className="dashboard-summary">
              <div className="workspace-panel"><dt>Análisis registrados</dt><dd>{counter.format(summary.total)}</dd></div>
              <div className="workspace-panel"><dt>Completados</dt><dd>{counter.format(summary.completed)}</dd></div>
              <div className="workspace-panel"><dt>Por revisar</dt><dd>{counter.format(summary.needs_review)}</dd></div>
            </dl>
            {summary.pending_model > 0 && (
              <p className="dashboard-pending">
                {summary.pending_model === 1 ? "1 foto guardada" : `${counter.format(summary.pending_model)} fotos guardadas`} · Modelo pendiente
              </p>
            )}
          </section>
        ) : <p className="dashboard-message" role="alert">El resumen de actividad no está disponible.</p>}
        <div className="dashboard-grid">
          {summary && <WeeklyActivity summary={summary} period={period} />}
          <section className="workspace-panel dashboard-recent" aria-labelledby="recent-title">
            <div className="workspace-section-heading">
              <h2 id="recent-title">Análisis recientes</h2>
              <Link href="/history" className="text-link">Ver historial <span aria-hidden="true">↗</span></Link>
            </div>
            {history ? <DiagnosisList diagnoses={history.results} /> : <p role="alert">El historial no está disponible en este momento.</p>}
          </section>
        </div>
      </>}
    </>
  );
}
