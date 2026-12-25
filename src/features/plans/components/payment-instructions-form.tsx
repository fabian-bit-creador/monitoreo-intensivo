import { FormEvent, useState } from "react";
import { Save } from "lucide-react";
import { savePaymentInstructions } from "@/features/plans/lib/plans-service";
import { useAction } from "@/lib/use-remote";

export function PaymentInstructionsForm({ text, onSaved }: { text: string; onSaved: () => Promise<void> }) {
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("instructions") ?? "");
    setSaved(false);
    setSaved(await run(async () => {
      await savePaymentInstructions(value);
      await onSaved();
    }));
  }

  return (
    <form className="form-stack plan-form platform-item" onSubmit={(event) => void submit(event)}>
      <label>
        <span>Instrucciones de pago</span>
        <textarea name="instructions" rows={4} maxLength={2000} defaultValue={text} placeholder="Ej.: datos de transferencia y correo donde enviar el comprobante." />
      </label>
      <p className="field-hint">Las ve quien solicita un plan, dentro de la app.</p>
      {error ? <div className="error-banner" role="alert">{error}</div> : null}
      <div className="plan-actions">
        <button className="secondary-button" disabled={busy}><Save size={16} /> Guardar instrucciones</button>
        {saved ? <p className="field-hint" role="status">Guardado.</p> : null}
      </div>
    </form>
  );
}
