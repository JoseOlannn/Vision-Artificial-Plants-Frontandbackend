import Link from "next/link";
import type { DiagnosisSummary } from "../../types/verdia";

export const activityPeriods = ["4", "8", "12"] as const;
export type ActivityPeriod = (typeof activityPeriods)[number];

const shortDate = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeZone: "UTC" });

export function WeeklyActivity({ summary, period }: { summary: DiagnosisSummary; period: ActivityPeriod }) {
  const maximum = Math.max(...summary.weeks.map(({ count }) => count), 1);
  const step = Math.ceil(maximum / 4);
  const ceiling = 4 * step;

  return (
    <section className="workspace-panel dashboard-activity" aria-labelledby="activity-title">
      <div className="dashboard-chart-heading">
        <div>
          <h2 id="activity-title">Actividad semanal</h2>
          <p>Fotos registradas por semana</p>
        </div>
        {summary.active_weeks >= 2 && (
          <nav className="activity-periods" aria-label="Periodo de actividad">
            {activityPeriods.map((weeks) => (
              <Link key={weeks} href={`/dashboard?semanas=${weeks}`} scroll={false}
                aria-current={weeks === period ? "true" : undefined} aria-label={`${weeks} semanas`}>
                {weeks} sem.
              </Link>
            ))}
          </nav>
        )}
      </div>
      {summary.active_weeks < 2 ? (
        <p className="workspace-empty">La gráfica estará disponible cuando tengas fotos registradas en al menos dos semanas.</p>
      ) : (
        <>
          {summary.weeks.every(({ count }) => count === 0) && <p className="activity-message">No hay fotos registradas en este periodo.</p>}
          <div className="activity-chart">
            <div className="activity-axis" aria-hidden="true">
              {[4, 3, 2, 1, 0].map((mark) => <span key={mark}>{mark * step}</span>)}
            </div>
            <ol className="activity-columns" aria-label={`Fotos de las últimas ${period} semanas`}>
              {summary.weeks.map(({ week, count }) => {
                const date = new Date(`${week}T00:00:00Z`);
                const label = `Semana del ${longDate.format(date)}: ${count} ${count === 1 ? "foto" : "fotos"}`;
                return (
                  <li key={week} title={label}>
                    <span className="workspace-sr-only">{label}</span>
                    <div className="activity-track" aria-hidden="true">
                      <span className="activity-bar" data-empty={count === 0} style={{ height: `${count / ceiling * 100}%` }}>
                        <span>{count}</span>
                      </span>
                    </div>
                    <time dateTime={week} aria-hidden="true">{shortDate.format(date)}</time>
                  </li>
                );
              })}
            </ol>
          </div>
        </>
      )}
    </section>
  );
}
