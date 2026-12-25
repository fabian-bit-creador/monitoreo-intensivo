import { FormEvent, useState } from "react";
import { AlertTriangle, Save } from "lucide-react";
import { MAX_COURSES, MAX_PRICE, MAX_SEATS, optionalNumber, planFeatures, priceText } from "@/features/plans/lib/plan-text";
import { savePlan, type Plan } from "@/features/plans/lib/plans-service";
import { useAction } from "@/lib/use-remote";

export function PlanEditor({ plan, onSaved }: { plan: Plan; onSaved: () => Promise<void> }) {
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaved(false);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    setSaved(await run(async () => {
      await savePlan({
        ...plan,
        name: text("name"),
        description: text("description"),
        published: form.get("published") === "on",
        max_courses: optionalNumber(form.get("maxCourses"), MAX_COURSES),
        seats: optionalNumber(form.get("seats"), MAX_SEATS),
        monthly_price: optionalNumber(form.get("monthlyPrice"), MAX_PRICE),
        yearly_price: optionalNumber(form.get("yearlyPrice"), MAX_PRICE),
        monthly_payment_url: text("monthlyUrl") || null,
        yearly_payment_url: text("yearlyUrl") || null,
      });
      await onSaved();
    }));
  }

  return (
    <details className="platform-item plan-editor">
      <summary>
        <strong>{plan.name}</strong>
        <span className={`role-badge ${plan.published ? "teacher" : "admin"}`}>{plan.published ? "Publicado" : "Oculto"}</span>
        <small>{priceText(plan)} · {planFeatures(plan).join(" · ")}</small>
      </summary>
      <form className="form-stack plan-form" onSubmit={(event) => void submit(event)}>
        <label><span>Nombre</span><input name="name" defaultValue={plan.name} maxLength={60} required /></label>
        <label><span>Descripción</span><textarea name="description" defaultValue={plan.description} rows={2} maxLength={600} /></label>
        <div className="form-row">
          <label><span>Cursos vigentes por docente</span><input name="maxCourses" inputMode="numeric" defaultValue={plan.max_courses ?? ""} placeholder="Sin límite" /></label>
          {plan.audience === "institution" ? (
            <label><span>Personas del equipo</span><input name="seats" inputMode="numeric" defaultValue={plan.seats ?? ""} placeholder="Sin límite" /></label>
          ) : null}
        </div>
        {plan.is_free ? null : (
          <>
            <div className="form-row">
              <label><span>Precio mensual ($)</span><input name="monthlyPrice" inputMode="numeric" defaultValue={plan.monthly_price ?? ""} placeholder="Consultar" /></label>
              <label><span>Precio anual ($)</span><input name="yearlyPrice" inputMode="numeric" defaultValue={plan.yearly_price ?? ""} placeholder="Consultar" /></label>
            </div>
            <label><span>Enlace de pago mensual (opcional)</span><input type="url" name="monthlyUrl" defaultValue={plan.monthly_payment_url ?? ""} placeholder="https://…" /></label>
            <label><span>Enlace de pago anual (opcional)</span><input type="url" name="yearlyUrl" defaultValue={plan.yearly_payment_url ?? ""} placeholder="https://…" /></label>
          </>
        )}
        <label className="check-row">
          <input type="checkbox" name="published" defaultChecked={plan.published} />
          <span>Publicado</span>
        </label>
        {plan.is_free ? (
          <div className="form-help warning">
            <AlertTriangle size={17} />
            <p>Al publicarlo, su límite rige para todas las cuentas sin plan pagado. Nadie pierde cursos: solo no podrá agregar otros sobre el límite.</p>
          </div>
        ) : null}
        {error ? <div className="error-banner" role="alert"><AlertTriangle size={17} /> {error}</div> : null}
        <div className="plan-actions">
          <button className="primary-button" disabled={busy}><Save size={16} /> Guardar plan</button>
          {saved ? <p className="field-hint" role="status">Guardado.</p> : null}
        </div>
      </form>
    </details>
  );
}
