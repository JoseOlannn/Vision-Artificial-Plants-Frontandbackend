import { ActionForm } from "../../../components/forms/action-form";
import { updateProfile } from "../../../features/profile/actions";
import { getAccount } from "../../../services/django";

const roleLabels = { productor: "Productor", experto: "Experto", admin: "Administrador" };

export default async function ProfilePage() {
  const account = await getAccount();
  if (!account) return null;
  return (
    <>
      <h1>Tu perfil</h1>
      <p className="workspace-intro">Consulta tu cuenta y actualiza tu nombre.</p>
      <section className="workspace-panel workspace-panel-narrow" aria-label="Datos de perfil">
        <dl className="diagnosis-meta">
          <div><dt>Correo electrónico</dt><dd>{account.email}</dd></div>
          <div><dt>Rol</dt><dd>{roleLabels[account.role]}</dd></div>
        </dl>
        <ActionForm action={updateProfile} submit="Guardar cambios" waiting="Guardando…">
          <div className="workspace-form-pair">
            <label>Nombre<input name="first_name" autoComplete="given-name" maxLength={150} defaultValue={account.first_name} /></label>
            <label>Apellidos<input name="last_name" autoComplete="family-name" maxLength={150} defaultValue={account.last_name} /></label>
          </div>
        </ActionForm>
      </section>
    </>
  );
}
