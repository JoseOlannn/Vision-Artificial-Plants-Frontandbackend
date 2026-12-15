import type { ReactNode } from "react";
import { WorkspaceHeader } from "../../components/layout/workspace-header";
import { getAccount } from "../../services/django";

export default async function ProtectedLayout({ children }: { children: ReactNode }) {
  const account = await getAccount();
  const names = [account?.first_name.trim(), account?.last_name.trim()].filter(Boolean);
  const initials = names.map((name) => Array.from(name ?? "")[0]).join("").toLocaleUpperCase("es-MX")
    || account?.email[0]?.toLocaleUpperCase("es-MX") || "V";
  return (
    <div className="workspace-shell workspace-private">
      <WorkspaceHeader name={names.join(" ") || "Mi cuenta"} initials={initials} />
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
