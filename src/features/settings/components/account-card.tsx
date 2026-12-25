import { FormEvent, useState } from "react";
import { KeyRound, LogOut, Save, UserRound } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { NewPasswordForm } from "@/features/auth/components/new-password-form";
import type { RemoteAccount } from "@/features/monitoring/repositories";

const ROLE_LABELS: Record<RemoteAccount["schools"][number]["role"], string> = {
  admin: "Administración",
  coordinator: "Coordinación",
  teacher: "Docente",
};

type AccountCardProps = {
  account: RemoteAccount;
  busy: boolean;
  onUpdateName: (fullName: string) => Promise<boolean>;
  onSignOut: () => void;
  /** Devuelve un mensaje de error, o null si se guardó. */
  onChangePassword: (password: string) => Promise<string | null>;
};

export function AccountCard({ account, busy, onUpdateName, onSignOut, onChangePassword }: AccountCardProps) {
  const [name, setName] = useState(account.fullName);
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const changed = name.trim() !== "" && name.trim() !== account.fullName;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (changed) await onUpdateName(name.trim());
  }

  return (
    <article className="card settings-card">
      <div className="card-heading">
        <div><p className="eyebrow">Cuenta</p><h2>{account.fullName}</h2></div>
        <UserRound size={20} />
      </div>
      <ul className="settings-list">
        <li>{account.email}</li>
        {account.schools.map((school) => (
          <li key={school.id}>
            {school.name} · {school.kind === "personal" ? "tu espacio personal" : ROLE_LABELS[school.role]}
          </li>
        ))}
        <li>Tus clases y registros quedan a nombre de esta cuenta.</li>
      </ul>
      <form className="form-stack account-form" onSubmit={(event) => void submit(event)}>
        <label>
          <span>Nombre que aparece en informes</span>
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={200} />
        </label>
        <div className="backup-actions">
          <button className="secondary-button" disabled={!changed || busy}>
            <Save size={17} /> Guardar nombre
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setPasswordSaved(false);
              setChangingPassword(true);
            }}
          >
            <KeyRound size={17} /> Cambiar contraseña
          </button>
          <button type="button" className="secondary-button" onClick={onSignOut}>
            <LogOut size={17} /> Cerrar sesión
          </button>
        </div>
        {passwordSaved ? <p className="field-hint" role="status">Contraseña actualizada.</p> : null}
      </form>
      {changingPassword ? (
        <Modal title="Cambiar contraseña" onClose={() => setChangingPassword(false)}>
          <NewPasswordForm
            onSave={onChangePassword}
            onDone={() => {
              setChangingPassword(false);
              setPasswordSaved(true);
            }}
          />
        </Modal>
      ) : null}
    </article>
  );
}
