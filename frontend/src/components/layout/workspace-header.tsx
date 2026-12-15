"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { logout } from "../../features/auth/actions";
import { VerdiaBrand } from "./verdia-brand";

export function WorkspaceHeader({ name, initials }: { name: string; initials: string }) {
  const path = usePathname();
  const profile = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);

  useEffect(() => {
    function closeOnOutsideClick(event: PointerEvent) {
      if (profile.current?.open && event.target instanceof Node && !profile.current.contains(event.target)) {
        profile.current.open = false;
      }
    }

    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, []);

  const onHistory = path === "/history" || (path.startsWith("/analysis/") && path !== "/analysis/new");

  return (
    <header className="workspace-header">
      <div className="workspace-nav workspace-nav-private">
        <VerdiaBrand />
        <nav aria-label="Navegación de Verdia">
          <Link href="/dashboard" aria-current={path === "/dashboard" ? "page" : undefined}>Panel</Link>
          <Link href="/history" aria-current={onHistory ? (path === "/history" ? "page" : "location") : undefined}>Historial</Link>
        </nav>
        <details className="workspace-profile" ref={profile} onKeyDown={(event) => {
          if (event.key === "Escape" && profile.current?.open) {
            profile.current.open = false;
            trigger.current?.focus();
          }
        }}>
          <summary ref={trigger} aria-label="Menú de perfil">
            <span className="workspace-avatar" aria-hidden="true">{initials}</span>
            <span className="workspace-profile-name">{name}</span>
            <span className="workspace-chevron" aria-hidden="true" />
          </summary>
          <div className="workspace-profile-menu">
            <Link href="/profile" onNavigate={() => { if (profile.current) profile.current.open = false; }}>Mi perfil</Link>
            <form action={logout}><button type="submit">Cerrar sesión</button></form>
          </div>
        </details>
      </div>
    </header>
  );
}
