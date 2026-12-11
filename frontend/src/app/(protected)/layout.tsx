import Link from "next/link";
import type { ReactNode } from "react";
import { VerdiaBrand } from "../../components/layout/verdia-brand";
import { logout } from "../../features/auth/actions";
import { getAccount } from "../../services/django";

export default async function ProtectedLayout({ children }: { children: ReactNode }) {
  const account = await getAccount();
  return (
    <div className="workspace-shell">
      <header className="workspace-header">
        <div className="workspace-nav">
          <VerdiaBrand />
          <nav aria-label="Navegación de Verdia">
            <Link href="/dashboard">Panel</Link>
            <Link href="/analysis/new">Nuevo análisis</Link>
            <Link href="/history">Historial</Link>
            <Link href="/profile">Perfil</Link>
          </nav>
          <form action={logout}><button className="logout-button" type="submit">Cerrar sesión</button></form>
        </div>
      </header>
      <main className="workspace-main">
        {account ? children : (
          <>
            <h1>Servicio temporalmente fuera de línea</h1>
            <p className="workspace-intro">Intenta recargar la página en unos minutos.</p>
          </>
        )}
      </main>
    </div>
  );
}
