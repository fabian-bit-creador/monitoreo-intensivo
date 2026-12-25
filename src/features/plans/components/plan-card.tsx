"use client";

import { useState } from "react";
import { AlertTriangle, BadgeCheck, CreditCard, ExternalLink } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import type { RemoteAccount } from "@/features/monitoring/repositories";
import { longDate, paymentUrl, PERIOD_LABELS, usageText } from "@/features/plans/lib/plan-text";
import { cancelPlanRequest, type PlanOverview } from "@/features/plans/lib/plans-service";
import { useAction } from "@/lib/use-remote";
import { PlanPicker } from "./plan-picker";

type PlanCardProps = {
  overview: PlanOverview;
  managedSchools: RemoteAccount["schools"];
  onChanged: () => Promise<void>;
};

export function PlanCard({ overview, managedSchools, onChanged }: PlanCardProps) {
  const { summary, plans, lastRequest } = overview;
  const { plan, activeCourses, expired } = summary;
  const [choosing, setChoosing] = useState(false);
  const { busy, error, run } = useAction();
  const offered = plans.filter((item) => item.published && !item.is_free);
  const pending = lastRequest?.status === "pending" ? lastRequest : null;
  const requested = plans.find((item) => item.code === pending?.plan_code);
  const link = pending && requested ? paymentUrl(requested, pending.billing_period) : null;

  // Mientras no se ofrezcan planes, la cuenta no tiene nada que decidir.
  if (!plan && !offered.length && !pending) return null;

  return (
    <article className="card settings-card">
      <div className="card-heading">
        <div><p className="eyebrow">Plan</p><h2>{plan?.name ?? "Sin plan asignado"}</h2></div>
        <BadgeCheck size={20} />
      </div>
      <ul className="settings-list">
        <li>{usageText({ plan, activeCourses })}.</li>
        {plan?.source === "institution" ? <li>Incluido por {plan.schoolName}.</li> : null}
        {plan && plan.source !== "free" ? (
          <li>{plan.endsOn ? `Vigente hasta el ${longDate(plan.endsOn)}.` : "Sin fecha de término."}</li>
        ) : null}
      </ul>
      {expired && (!plan || plan.source === "free") ? (
        <div className="form-help warning plan-notice">
          <AlertTriangle size={17} />
          <p>El plan {expired.name} terminó el {longDate(expired.endedOn)}. Tus cursos y registros siguen disponibles.</p>
        </div>
      ) : null}

      {pending ? (
        <div className="plan-request">
          <strong>Solicitud enviada: {requested?.name ?? pending.plan_code}, {PERIOD_LABELS[pending.billing_period].toLocaleLowerCase("es")}</strong>
          <p>{summary.paymentInstructions || "Te contactaremos a tu correo para coordinar el pago."}</p>
          <p>El plan se activa cuando se confirma el pago.</p>
          <div className="plan-actions">
            {link ? (
              <a className="primary-button" href={link} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={16} /> Ir a pagar
              </a>
            ) : null}
            <button
              className="secondary-button"
              disabled={busy}
              onClick={() => void run(async () => {
                await cancelPlanRequest(pending.id);
                await onChanged();
              })}
            >
              Cancelar solicitud
            </button>
          </div>
        </div>
      ) : (
        <>
          {lastRequest?.status === "rejected" ? (
            <div className="form-help warning plan-notice">
              <AlertTriangle size={17} />
              <p>Tu última solicitud no se aprobó.{lastRequest.reply ? ` ${lastRequest.reply}` : ""}</p>
            </div>
          ) : null}
          {offered.length ? (
            <div className="plan-actions">
              <button className="secondary-button" onClick={() => setChoosing(true)}><CreditCard size={17} /> Ver planes</button>
            </div>
          ) : null}
        </>
      )}
      {error ? <div className="error-banner" role="alert"><AlertTriangle size={17} /> {error}</div> : null}

      {choosing ? (
        <Modal title="Planes" onClose={() => setChoosing(false)}>
          <PlanPicker
            plans={plans.filter((item) => item.published)}
            currentCode={plan?.code ?? null}
            managedSchools={managedSchools}
            onDone={async () => {
              await onChanged();
              setChoosing(false);
            }}
          />
        </Modal>
      ) : null}
    </article>
  );
}
