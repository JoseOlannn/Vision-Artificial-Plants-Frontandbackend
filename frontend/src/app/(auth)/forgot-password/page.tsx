import Link from "next/link";
import { ActionForm } from "../../../components/forms/action-form";
import { requestPasswordReset } from "../../../features/auth/actions";

export default function ForgotPasswordPage() {
  return (
    <>
      <h1>Recupera tu cuenta</h1>
      <p className="workspace-intro">Escribe el correo que usas para entrar a Verdia.</p>
      <ActionForm action={requestPasswordReset} submit="Solicitar enlace" waiting="Enviando…" oneTime>
        <label>Correo electrónico<input name="email" type="email" autoComplete="email" required /></label>
      </ActionForm>
      <p className="auth-switch"><Link href="/login">Volver a iniciar sesión</Link></p>
    </>
  );
}
