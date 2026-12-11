import Link from "next/link";
import { VerdiaBrand } from "../../../components/layout/verdia-brand";

export default function AboutPage() {
  return (
    <div className="workspace-shell">
      <header className="workspace-header">
        <div className="workspace-nav"><VerdiaBrand /><Link href="/dashboard" className="button-primary">Comenzar ↗</Link></div>
      </header>
      <main className="workspace-main">
        <h1>Acerca de Verdia</h1>
        <p className="workspace-intro">Un proyecto de visión artificial para apoyar la observación de cultivos en campo.</p>
        <div className="about-grid">
          <section className="workspace-panel"><h2>Objetivo</h2><p>Facilitar a productores y técnicos el registro de fotos, la evaluación visual preliminar y el seguimiento de sus observaciones.</p></section>
          <section className="workspace-panel"><h2>Equipo</h2><p>El proyecto reúne trabajo de desarrollo web, preparación de datos y evaluación de modelos, con revisión agronómica para los casos que requieren validación.</p></section>
          <section className="workspace-panel"><h2>Tecnología</h2><p>Next.js para la interfaz, Django REST Framework para la API y TensorFlow/Keras para cargar el modelo cuando esté disponible.</p></section>
        </div>
      </main>
    </div>
  );
}
