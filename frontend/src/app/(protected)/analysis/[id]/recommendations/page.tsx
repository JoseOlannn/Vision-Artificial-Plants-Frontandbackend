import Link from "next/link";
import { notFound } from "next/navigation";
import { authorizedFetch } from "../../../../../services/django";

type Recommendations = {
  state: "available" | "pending_result" | "unavailable";
  items: { id: number; title: string; guidance: string; source_title: string; source_url: string }[];
};

export default async function RecommendationsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d{0,15}$/.test(id)) notFound();
  const response = await authorizedFetch(`/diagnoses/${id}/recommendations`);
  if (response.status === 404) notFound();
  const recommendations: Recommendations | null = response.ok ? await response.json() : null;
  return (
    <>
      <Link href={`/analysis/${id}`} className="text-link workspace-back">← Análisis #{id}</Link>
      <h1>Orientación agronómica</h1>
      <p className="workspace-intro">Consulta las recomendaciones publicadas para este resultado.</p>
      <section className="workspace-panel workspace-panel-narrow" aria-label="Recomendaciones">
        {!recommendations && <p role="alert">No pudimos consultar las recomendaciones.</p>}
        {recommendations?.state === "pending_result" && <p>Las recomendaciones requieren un resultado de análisis disponible o revisado.</p>}
        {recommendations?.state === "unavailable" && <p>Todavía no hay recomendaciones publicadas para esta condición.</p>}
        {recommendations?.state === "available" && (
          <ul className="recommendation-list">
            {recommendations.items.map((item) => (
              <li key={item.id}>
                <h2>{item.title}</h2>
                <p>{item.guidance}</p>
                <a className="text-link" href={item.source_url}>{item.source_title} <span aria-hidden="true">↗</span></a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
