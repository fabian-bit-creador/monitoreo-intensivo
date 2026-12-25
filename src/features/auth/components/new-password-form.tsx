import { FormEvent, useState } from "react";
import { AlertTriangle, KeyRound, LoaderCircle } from "lucide-react";
import { MIN_PASSWORD_LENGTH, passwordProblem } from "@/features/auth/lib/auth-messages";
import { PasswordField } from "./password-field";

type NewPasswordFormProps = {
  /** Devuelve un mensaje de error, o null si se guardó. */
  onSave: (password: string) => Promise<string | null>;
  onDone?: () => void;
};

export function NewPasswordForm({ onSave, onDone }: NewPasswordFormProps) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = passwordProblem(password);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError("");
    const message = await onSave(password);
    setBusy(false);
    if (message) {
      setError(message);
      return;
    }
    setPassword("");
    onDone?.();
  }

  return (
    <form className="form-stack" onSubmit={(event) => void submit(event)}>
      <PasswordField
        label="Contraseña nueva"
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
        hint={`Al menos ${MIN_PASSWORD_LENGTH} caracteres.`}
      />
      {error ? <div className="error-banner" role="alert"><AlertTriangle size={17} /> {error}</div> : null}
      <button className="primary-button wide" disabled={busy}>
        {busy ? <LoaderCircle className="spin" size={18} /> : <KeyRound size={18} />} Guardar contraseña
      </button>
    </form>
  );
}
