import Link from "next/link";
import { login } from "../../../features/auth/actions";
import { AuthForm } from "../../../features/auth/auth-form";
import { AuthSwitchLink } from "../../../features/auth/auth-scene";

export default function LoginPage() {
  return (
    <>
      <h1>Inicia sesión</h1>
      <p className="workspace-intro">Consulta tus fotos y sigue el estado de tus cultivos.</p>
      <AuthForm action={login} submit="Iniciar sesión" waiting="Iniciando sesión…">
        <label>Correo electrónico<input name="email" type="email" autoComplete="email" required /></label>
        <label>Contraseña<input name="password" type="password" autoComplete="current-password" required /></label>
      </AuthForm>
      <p className="auth-switch auth-recovery"><Link href="/forgot-password">¿Olvidaste tu contraseña?</Link></p>
      <p className="auth-switch auth-alternative">¿Primera vez en Verdia? <AuthSwitchLink href="/register">Crea una cuenta</AuthSwitchLink></p>
    </>
  );
}
