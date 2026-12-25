import { FormEvent } from "react";
import { AlertTriangle, Save } from "lucide-react";
import { todayIso } from "@/lib/date";
import { longDate, MAX_SEATS, optionalNumber } from "@/features/plans/lib/plan-text";
import { updateSubscription, type Plan, type PlatformSubscription } from "@/features/plans/lib/plans-service";
import { useAction } from "@/lib/use-remote";

type SubscriptionEditorProps = { subscription: PlatformSubscription; plans: Plan[]; onSaved: () => Promise<void> };

export function SubscriptionEditor({ subscription, plans, onSaved }: SubscriptionEditorProps) {
  const { busy, error, run } = useAction();
  const expired = subscription.ends_on !== null && subscription.ends_on < todayIso();
  const plan = plans.find((item) => item.code === subscription.plan_code);
  const isInstitution = subscription.kind === "institution";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(async () => {
      await updateSubscription(subscription.school_id, {
        planCode: String(form.get("plan")),
        seats: isInstitution ? optionalNumber(form.get("seats"), MAX_SEATS) : null,
        endsOn: String(form.get("endsOn") ?? "") || null,
      });
      await onSaved();
    });
  }

  return (
    <details className="platform-item plan-editor">
      <summary>
        <strong>{subscription.holder || subscription.contact_email}</strong>
        <span className={`role-badge ${expired ? "admin" : "teacher"}`}>{expired ? "Vencido" : "Vigente"}</span>
        <small>
          {plan?.name ?? subscription.plan_code}
          {subscription.ends_on ? ` · hasta el ${longDate(subscription.ends_on)}` : " · sin término"}
          {isInstitution ? ` · ${subscription.seats_used} de ${subscription.seats ?? "∞"} cupos` : ""}
        </small>
      </summary>
      <form className="form-stack plan-form" onSubmit={submit}>
        {subscription.contact_email ? <p className="field-hint">Contacto: {subscription.contact_email}</p> : null}
        <label>
          <span>Plan</span>
          <select name="plan" defaultValue={subscription.plan_code}>
            {plans.filter((item) => item.audience === subscription.kind && !item.is_free).map((item) => (
              <option key={item.code} value={item.code}>{item.name}</option>
            ))}
          </select>
        </label>
        <div className="form-row">
          <label><span>Vigente hasta</span><input type="date" name="endsOn" defaultValue={subscription.ends_on ?? ""} /></label>
          {isInstitution ? (
            <label><span>Cupos</span><input name="seats" inputMode="numeric" defaultValue={subscription.seats ?? ""} placeholder="Los del plan" /></label>
          ) : null}
        </div>
        <p className="field-hint">Para terminar un plan, elige una fecha pasada. Sin fecha, no vence.</p>
        {error ? <div className="error-banner" role="alert"><AlertTriangle size={17} /> {error}</div> : null}
        <div className="plan-actions"><button className="primary-button" disabled={busy}><Save size={16} /> Guardar cambios</button></div>
      </form>
    </details>
  );
}
