"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="status-page">
      <h1>Esta página no pudo cargarse.</h1>
      <button className="button-primary" type="button" onClick={reset}>Intentar de nuevo</button>
    </main>
  );
}
