import Link from "next/link";
import { DiagnosisList } from "../../../features/history/diagnosis-list";
import { authorizedFetch, getAccount } from "../../../services/django";
import type { DiagnosisPage } from "../../../types/verdia";

export default async function DashboardPage() {
  const account = await getAccount();
  if (!account) return null;
  const response = await authorizedFetch("/diagnoses?page_size=4");
  const history: DiagnosisPage | null = response.ok ? await response.json() : null;
  return (
    <>
      <div className="workspace-heading">
        <div>
          <h1>{account.first_name ? `Hola, ${account.first_name}.` : "Tu panel de campo"}</h1>
          <p className="workspace-intro">Consulta tus registros y comienza un análisis con una foto.</p>
        </div>
        <Link href="/analysis/new" className="button-primary">Nuevo análisis <span aria-hidden="true">↗</span></Link>
      </div>
      <section className="workspace-panel" aria-labelledby="recent-title">
        <div className="workspace-section-heading">
          <h2 id="recent-title">Análisis recientes</h2>
          <Link href="/history" className="text-link">Ver historial <span aria-hidden="true">↗</span></Link>
        </div>
        {history ? <DiagnosisList diagnoses={history.results} /> : <p role="alert">El historial no está disponible en este momento.</p>}
      </section>
    </>
  );
}
