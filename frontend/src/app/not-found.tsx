import Link from "next/link";

export default function NotFoundPage() {
  return (
    <main className="status-page">
      <h1>Página no disponible</h1>
      <Link className="button-primary" href="/">Volver al inicio</Link>
    </main>
  );
}
