import Link from "next/link";
import { diagnosisStatuses } from "../../../features/analysis/presentation";
import { DiagnosisList } from "../../../features/history/diagnosis-list";
import { HistoryFilters } from "../../../features/history/history-filters";
import { authorizedFetch } from "../../../services/django";
import { getPlotOptions } from "../../../services/plots";
import type { DiagnosisPage, DiagnosisStatus } from "../../../types/verdia";

function filterDate(value: string | string[] | undefined) {
  if (typeof value !== "string" || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value) ? value : "";
}

export default async function HistoryPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const status = typeof query.status === "string" && Object.hasOwn(diagnosisStatuses, query.status)
    ? query.status as DiagnosisStatus
    : "";
  const requestedPage = Number(query.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage <= 2_147_483_647
    ? requestedPage : 1;
  const search = typeof query.search === "string" ? query.search.trim().slice(0, 160) : "";
  const plot = typeof query.plot === "string" && /^[1-9]\d{0,15}$/.test(query.plot)
    && Number.isSafeInteger(Number(query.plot)) ? query.plot : "";
  const dateFrom = filterDate(query.date_from);
  const dateTo = filterDate(query.date_to);
  const invalidRange = Boolean(dateFrom && dateTo && dateFrom > dateTo);
  const filters = { search, status, plot, date_from: dateFrom, date_to: dateTo };
  const active = Object.entries(filters).filter(([, value]) => value);
  function parameters(number: number) {
    const params = new URLSearchParams(active);
    params.set("page", String(number));
    return params;
  }
  const apiParams = parameters(page);
  if (status === "needs_review") apiParams.set("validation_status", "unreviewed");
  if (status === "completed") {
    apiParams.delete("status");
    apiParams.set("resolved", "true");
  }
  const [response, plots] = await Promise.all([
    invalidRange ? null : authorizedFetch(`/diagnoses?${apiParams}`),
    getPlotOptions(),
  ]);
  const history: DiagnosisPage | null = response?.ok ? await response.json() : null;
  const totalPages = history ? Math.max(1, Math.ceil(history.count / history.page_size)) : 1;
  return (
    <>
      <div className="workspace-heading">
        <div><h1>Historial</h1><p className="workspace-intro">Consulta los análisis guardados en tu cuenta.</p></div>
        <Link href="/analysis/new" className="button-primary">Analizar una foto <span aria-hidden="true">↗</span></Link>
      </div>
      <section className="workspace-panel history-panel" aria-label="Historial de análisis">
        <HistoryFilters count={active.length}>
          <form className="history-filter" action="/history" key={new URLSearchParams(active).toString()}>
            <label className="history-search">Buscar
              <input name="search" type="search" placeholder="Cultivo o parcela" maxLength={160} defaultValue={search} />
            </label>
            <label>Estado
              <select name="status" defaultValue={status}>
                <option value="">Todos los estados</option>
                {Object.entries(diagnosisStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            {(plots.length > 0 || plot) && (
              <label>Parcela
                <select name="plot" defaultValue={plot}>
                  <option value="">Todas las parcelas</option>
                  {plot && !plots.some(({ id }) => String(id) === plot) && <option value={plot}>Parcela #{plot}</option>}
                  {plots.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            )}
            <label>Desde <input name="date_from" type="date" defaultValue={dateFrom} /></label>
            <label>Hasta <input name="date_to" type="date" defaultValue={dateTo} /></label>
            <div className="history-filter-actions">
              <button type="submit" className="button-secondary">Aplicar filtros</button>
              {active.length > 0 && <Link href="/history" className="text-link">Limpiar</Link>}
            </div>
          </form>
        </HistoryFilters>
        {invalidRange && <p className="form-message form-error" role="alert">La fecha de inicio debe ser anterior o igual a la fecha final.</p>}
        {history ? (
          <>
            {history.count > 0 && <p className="history-result-count">{history.count} {history.count === 1 ? "análisis" : "análisis encontrados"}</p>}
            <DiagnosisList diagnoses={history.results} emptyMessage={active.length
              ? "Ningún análisis coincide con estos filtros." : "Todavía no tienes análisis guardados."} />
          </>
        ) : !invalidRange && <p role="alert">No pudimos consultar el historial.</p>}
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
