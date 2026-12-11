import { ActionForm } from "../../../../components/forms/action-form";
import { uploadDiagnosis } from "../../../../features/analysis/actions";
import { ImageField } from "../../../../features/analysis/image-field";
import { authorizedFetch } from "../../../../services/django";
import type { Plot } from "../../../../types/verdia";

export default async function NewAnalysisPage() {
  const response = await authorizedFetch("/plots/");
  const plots: Plot[] = response.ok ? (await response.json()).results : [];
  return (
    <>
      <h1>Nuevo análisis</h1>
      <p className="workspace-intro">Sube una foto enfocada de una hoja, un tallo o un fruto.</p>
      <section className="workspace-panel workspace-panel-narrow" aria-label="Carga de foto">
        <ActionForm action={uploadDiagnosis} submit="Enviar foto" waiting="Guardando y analizando…">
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
