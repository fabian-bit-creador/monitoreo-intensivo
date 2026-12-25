"use client";

import { FormEvent, useState } from "react";
import { AlertTriangle, Check } from "lucide-react";
import type { RemoteAccount } from "@/features/monitoring/repositories";
import { availablePeriods, MAX_SEATS, optionalNumber, PERIOD_LABELS, planFeatures, priceText } from "@/features/plans/lib/plan-text";
import { requestPlan, type BillingPeriod, type Plan } from "@/features/plans/lib/plans-service";
import { useAction } from "@/lib/use-remote";

type PlanPickerProps = {
  plans: Plan[];
  currentCode: string | null;
  managedSchools: RemoteAccount["schools"];
  onDone: () => Promise<void>;
};

const NEW_SCHOOL = "nuevo";

export function PlanPicker({ plans, currentCode, managedSchools, onDone }: PlanPickerProps) {
  const [chosen, setChosen] = useState<Plan | null>(null);
  const [school, setSchool] = useState(managedSchools[0]?.id ?? NEW_SCHOOL);
  // El mismo identificador en cada intento: reintentar no duplica la solicitud.
  const [requestId] = useState(() => crypto.randomUUID());
  const { busy, error, run } = useAction();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chosen) return;
    const form = new FormData(event.currentTarget);
    await run(async () => {
      await requestPlan({
        id: requestId,
        planCode: chosen.code,
        period: String(form.get("period")) as BillingPeriod,
        schoolId: chosen.audience === "institution" && school !== NEW_SCHOOL ? school : null,
        institutionName: String(form.get("institution") ?? ""),
        seats: optionalNumber(form.get("seats"), MAX_SEATS),
        message: String(form.get("message") ?? ""),
      });
      await onDone();
    });
  }

  if (!chosen) {
    return (
      <div className="plan-options">
        {plans.map((plan) => (
          <article key={plan.code} className="plan-option">
            <div>
              <h3>{plan.name}</h3>
              <strong>{priceText(plan)}</strong>
            </div>
            {plan.description ? <p>{plan.description}</p> : null}
            <ul className="settings-list">
              {planFeatures(plan).map((feature) => <li key={feature}><Check size={15} /> {feature}</li>)}
            </ul>
            {plan.is_free ? null : (
              <button className="primary-button" onClick={() => setChosen(plan)}>
                {plan.code === currentCode ? "Renovar" : `Elegir ${plan.name}`}
              </button>
            )}
          </article>
        ))}
      </div>
    );
  }

  return (
    <form className="form-stack plan-form" onSubmit={(event) => void submit(event)}>
      <div className="restore-summary">
        <p className="eyebrow">Plan elegido</p>
        <strong>{chosen.name} · {priceText(chosen)}</strong>
      </div>
      <label>
        <span>Período</span>
        <select name="period">
          {availablePeriods(chosen).map((period) => <option key={period} value={period}>{PERIOD_LABELS[period]}</option>)}
        </select>
      </label>
      {chosen.audience === "institution" ? (
        <>
          {managedSchools.length ? (
            <label>
              <span>Establecimiento</span>
              <select value={school} onChange={(event) => setSchool(event.target.value)}>
                {managedSchools.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                <option value={NEW_SCHOOL}>Otro establecimiento</option>
              </select>
            </label>
          ) : null}
          {school === NEW_SCHOOL ? (
            <label><span>Nombre del establecimiento</span><input name="institution" maxLength={200} required /></label>
          ) : null}
          <label><span>¿Cuántas personas lo usarán?</span><input name="seats" inputMode="numeric" defaultValue={chosen.seats ?? ""} /></label>
        </>
      ) : null}
      <label>
        <span>Mensaje (opcional)</span>
        <textarea name="message" rows={3} maxLength={1000} placeholder="Ej.: necesitamos factura." />
      </label>
      {error ? <div className="error-banner" role="alert"><AlertTriangle size={17} /> {error}</div> : null}
      <p className="field-hint">Enviar la solicitud no realiza ningún cobro.</p>
      <div className="import-actions">
        <button type="button" className="secondary-button wide" disabled={busy} onClick={() => setChosen(null)}>Volver</button>
        <button className="primary-button wide" disabled={busy}>Enviar solicitud</button>
      </div>
    </form>
  );
}
