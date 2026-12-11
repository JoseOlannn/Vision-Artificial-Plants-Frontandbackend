import Link from "next/link";
import { ActionForm } from "../../../components/forms/action-form";
import { login } from "../../../features/auth/actions";

export default function LoginPage() {
  return (
    <>
      <h1>Inicia sesión</h1>
      <p className="workspace-intro">Accede a tus fotos y análisis de campo.</p>
      <ActionForm action={login} submit="Entrar" waiting="Iniciando sesión…">
        <label>Correo electrónico<input name="email" type="email" autoComplete="email" required /></label>
        <label>Contraseña<input name="password" type="password" autoComplete="current-password" required /></label>
      </ActionForm>
      <p className="auth-switch"><Link href="/forgot-password">¿Olvidaste tu contraseña?</Link></p>
      <p className="auth-switch">¿Primera vez en Verdia? <Link href="/register">Crea una cuenta</Link></p>
    </>
  );
}
