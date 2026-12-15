import Link from "next/link";
import { ActionForm } from "../../../../components/forms/action-form";
import { uploadDiagnosis } from "../../../../features/analysis/actions";
import { ImageField } from "../../../../features/analysis/image-field";
import { getPlotOptions } from "../../../../services/plots";

export default async function NewAnalysisPage() {
  const plots = await getPlotOptions();
  return (
    <>
      <Link href="/dashboard" className="text-link workspace-back">← Panel</Link>
      <h1>Analizar una foto</h1>
      <p className="workspace-intro">Sube una foto enfocada de una hoja, un tallo o un fruto.</p>
      <section className="workspace-panel workspace-panel-narrow" aria-label="Carga de foto">
        <ActionForm action={uploadDiagnosis} submit="Enviar foto para análisis" waiting="Guardando y analizando…">
          <ImageField />
          {plots.length > 0 && (
            <label>Parcela (opcional)
              <select name="plot_id" defaultValue="">
                <option value="">Sin parcela</option>
                {plots.map((plot) => <option key={plot.id} value={plot.id}>{plot.name}</option>)}
              </select>
            </label>
          )}
        </ActionForm>
      </section>
    </>
  );
}
