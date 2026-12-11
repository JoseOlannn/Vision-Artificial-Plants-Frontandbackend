import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "../../../components/forms/action-form";
import { resetPassword } from "../../../features/auth/actions";

export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false, follow: false } };

export default async function ResetPasswordPage({ searchParams }: {
  searchParams: Promise<{ uid?: string; token?: string }>;
}) {
  const { uid, token } = await searchParams;
  const validLink = typeof uid === "string" && typeof token === "string"
    && /^[A-Za-z0-9_-]{1,100}$/.test(uid) && /^[A-Za-z0-9-]{1,100}$/.test(token);
  return (
    <>
      <h1>Cambia la contraseña</h1>
      {validLink ? (
        <>
          <p className="workspace-intro">Elige una contraseña nueva para tu cuenta de Verdia.</p>
          <ActionForm action={resetPassword.bind(null, uid, token)} submit="Guardar contraseña" waiting="Guardando…">
            <label>Nueva contraseña<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
            <label>Confirma tu contraseña<input name="password_confirmation" type="password" autoComplete="new-password" minLength={8} required /></label>
          </ActionForm>
        </>
      ) : <p className="workspace-intro">El enlace está incompleto. Solicita uno nuevo.</p>}
      <p className="auth-switch"><Link href="/forgot-password">Solicitar otro enlace</Link></p>
    </>
  );
}
