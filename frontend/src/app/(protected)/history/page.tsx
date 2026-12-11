import Link from "next/link";
import { diagnosisStatuses } from "../../../features/analysis/presentation";
import { DiagnosisList } from "../../../features/history/diagnosis-list";
import { authorizedFetch } from "../../../services/django";
import type { DiagnosisPage, DiagnosisStatus } from "../../../types/verdia";

export default async function HistoryPage({ searchParams }: {
  searchParams: Promise<{ page?: string; status?: string }>;
}) {
  const query = await searchParams;
  const status = typeof query.status === "string" && Object.hasOwn(diagnosisStatuses, query.status)
    ? query.status as DiagnosisStatus
    : "";
  const requestedPage = Number(query.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage <= 2_147_483_647
    ? requestedPage : 1;
  function parameters(number: number) {
    const params = new URLSearchParams({ page: String(number) });
    if (status) params.set("status", status);
    return params;
  }
  const response = await authorizedFetch(`/diagnoses?${parameters(page)}`);
  const history: DiagnosisPage | null = response.ok ? await response.json() : null;
  const totalPages = history ? Math.max(1, Math.ceil(history.count / history.page_size)) : 1;
  return (
    <>
      <div className="workspace-heading">
        <div><h1>Historial</h1><p className="workspace-intro">Consulta los análisis guardados en tu cuenta.</p></div>
        <Link href="/analysis/new" className="button-primary">Nuevo análisis <span aria-hidden="true">↗</span></Link>
      </div>
      <section className="workspace-panel" aria-label="Historial de análisis">
        <form className="history-filter" action="/history">
          <label>Estado
            <select name="status" defaultValue={status}>
              <option value="">Todos los estados</option>
              {Object.entries(diagnosisStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <button type="submit" className="button-secondary">Filtrar</button>
        </form>
        {history ? <DiagnosisList diagnoses={history.results} /> : <p role="alert">No pudimos consultar el historial.</p>}
        {history && (totalPages > 1 || page > 1) && (
          <nav className="history-pagination" aria-label="Páginas del historial">
            {page > 1 && <Link href={`/history?${parameters(page - 1)}`}>Anterior</Link>}
            <span>Página {page} de {totalPages}</span>
            {page < totalPages && <Link href={`/history?${parameters(page + 1)}`}>Siguiente</Link>}
          </nav>
        )}
      </section>
    </>
  );
}
