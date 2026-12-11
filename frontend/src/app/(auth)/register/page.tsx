import Link from "next/link";
import { ActionForm } from "../../../components/forms/action-form";
import { register } from "../../../features/auth/actions";

export default function RegisterPage() {
  return (
    <>
      <h1>Crea tu cuenta</h1>
      <p className="workspace-intro">Guarda tus observaciones y consulta tus análisis en un solo lugar.</p>
      <ActionForm action={register} submit="Crear cuenta" waiting="Creando cuenta…">
        <div className="workspace-form-pair">
          <label>Nombre<input name="first_name" autoComplete="given-name" maxLength={150} required /></label>
          <label>Apellidos<input name="last_name" autoComplete="family-name" maxLength={150} required /></label>
        </div>
        <label>Correo electrónico<input name="email" type="email" autoComplete="email" required /></label>
        <label>Contraseña<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
        <label>Confirma tu contraseña<input name="password_confirmation" type="password" autoComplete="new-password" minLength={8} required /></label>
      </ActionForm>
      <p className="auth-switch">¿Ya tienes cuenta? <Link href="/login">Inicia sesión</Link></p>
    </>
  );
}
