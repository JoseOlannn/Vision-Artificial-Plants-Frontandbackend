import { register } from "../../../features/auth/actions";
import { AuthForm } from "../../../features/auth/auth-form";
import { AuthSwitchLink } from "../../../features/auth/auth-scene";

export default function RegisterPage() {
  return (
    <>
      <h1>Crea tu cuenta</h1>
      <p className="workspace-intro">Guarda tus fotos y empieza a registrar lo que observas en campo.</p>
      <AuthForm action={register} submit="Crear cuenta" waiting="Creando cuenta…">
        <div className="workspace-form-pair">
          <label>Nombre<input name="first_name" autoComplete="given-name" maxLength={150} required /></label>
          <label>Apellidos<input name="last_name" autoComplete="family-name" maxLength={150} required /></label>
        </div>
        <label>Correo electrónico<input name="email" type="email" autoComplete="email" required /></label>
        <label>Contraseña<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
        <label>Confirma tu contraseña<input name="password_confirmation" type="password" autoComplete="new-password" minLength={8} required /></label>
      </AuthForm>
      <p className="auth-switch auth-alternative">¿Ya tienes cuenta? <AuthSwitchLink href="/login">Inicia sesión</AuthSwitchLink></p>
    </>
  );
}
