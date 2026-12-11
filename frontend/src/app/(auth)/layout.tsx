import type { ReactNode } from "react";
import { VerdiaBrand } from "../../components/layout/verdia-brand";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth-shell">
      <aside className="auth-photo">
        <VerdiaBrand />
        <p>Visión artificial<br />para el campo.</p>
      </aside>
      <div className="auth-content">
        <div className="auth-inner">{children}</div>
      </div>
    </main>
  );
}
