import { useRef } from "react";
import { AlertTriangle, Check, X } from "lucide-react";
import { shortDate, todayIso } from "@/lib/date";
import { longDate, MAX_SEATS, optionalNumber, PERIOD_LABELS, periodEnd, periodStart, priceText } from "@/features/plans/lib/plan-text";
import { resolvePlanRequest, type Plan, type PlatformRequest } from "@/features/plans/lib/plans-service";
import { useAction } from "@/lib/use-remote";

type RequestReviewProps = { request: PlatformRequest; plan: Plan | undefined; onResolved: () => Promise<void> };

export function RequestReview({ request, plan, onResolved }: RequestReviewProps) {
  const form = useRef<HTMLFormElement>(null);
  const { busy, error, run } = useAction();
  const isInstitution = plan?.audience === "institution";
  const endsOn = periodEnd(periodStart(todayIso(), request.current_ends_on), request.billing_period);

  function resolve(approve: boolean) {
    const values = new FormData(form.current ?? undefined);
    void run(async () => {
      await resolvePlanRequest(request.id, {
        approve,
        endsOn: String(values.get("endsOn") ?? "") || null,
        seats: isInstitution ? optionalNumber(values.get("seats"), MAX_SEATS) : null,
        reply: String(values.get("reply") ?? ""),
      });
      await onResolved();
    });
  }

  return (
    <form ref={form} className="form-stack plan-form platform-item" onSubmit={(event) => { event.preventDefault(); resolve(true); }}>
      <div>
        <strong>{request.institution_name ?? (request.requester_name || request.requester_email)}</strong>
        <p>
          {plan?.name ?? request.plan_code}, {PERIOD_LABELS[request.billing_period].toLocaleLowerCase("es")}
          {plan ? ` · ${priceText(plan)}` : ""} · {shortDate(request.created_at.slice(0, 10))}
        </p>
        <p>{request.institution_name && request.requester_name ? `${request.requester_name} · ` : ""}<a href={`mailto:${request.requester_email}`}>{request.requester_email}</a></p>
        {request.current_ends_on ? <p>Renovación: el plan actual rige hasta el {longDate(request.current_ends_on)}.</p> : null}
        {request.message ? <q>{request.message}</q> : null}
      </div>
      <div className="form-row">
        <label><span>Vigente hasta</span><input type="date" name="endsOn" min={todayIso()} defaultValue={endsOn} /></label>
        {isInstitution ? (
          <label><span>Cupos</span><input name="seats" inputMode="numeric" defaultValue={request.seats ?? plan?.seats ?? ""} placeholder="Sin límite" /></label>
        ) : null}
      </div>
      <label><span>Respuesta (opcional; se muestra si la rechazas)</span><input name="reply" maxLength={1000} /></label>
      {error ? <div className="error-banner" role="alert"><AlertTriangle size={17} /> {error}</div> : null}
      <div className="plan-actions">
        <button className="primary-button" disabled={busy}><Check size={16} /> Activar plan</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => resolve(false)}><X size={16} /> Rechazar</button>
      </div>
    </form>
  );
}
