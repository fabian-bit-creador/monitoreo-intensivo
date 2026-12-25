"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { loadPlatform, type PlanOverview } from "@/features/plans/lib/plans-service";
import { useRemote } from "@/lib/use-remote";
import { PlanEditor } from "./plan-editor";
import { PaymentInstructionsForm } from "./payment-instructions-form";
import { RequestReview } from "./request-review";
import { SubscriptionEditor } from "./subscription-editor";

type Tab = "requests" | "plans" | "subscriptions";

/** Solo para la administración de la plataforma. No muestra cursos ni estudiantes. */
export function PlatformCard({ overview, onChanged }: { overview: PlanOverview; onChanged: () => Promise<void> }) {
  const [tab, setTab] = useState<Tab>("requests");
  const { data, error, reload } = useRemote(loadPlatform);
  const requests = data?.requests ?? [];
  const pending = requests.filter((item) => item.status === "pending");
  const resolved = requests.filter((item) => item.status === "approved" || item.status === "rejected").slice(0, 8);
  const refresh = async () => {
    await Promise.all([reload(), onChanged()]);
  };
  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "requests", label: `Solicitudes (${pending.length})` },
    { id: "plans", label: "Planes" },
    { id: "subscriptions", label: "Activos" },
  ];

  return (
    <article className="card settings-card">
      <div className="card-heading">
        <div><p className="eyebrow">Administración de la plataforma</p><h2>Planes y cobros</h2></div>
        <SlidersHorizontal size={20} />
      </div>
      <div className="layout-tabs platform-tabs" role="group" aria-label="Planes y cobros">
        {tabs.map((item) => (
          <button key={item.id} type="button" className={tab === item.id ? "active" : ""} aria-pressed={tab === item.id} onClick={() => setTab(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
      {error ? <div className="error-banner" role="alert">{error}</div> : null}

      {tab === "requests" ? (
        <div className="platform-list">
          {data && !pending.length ? <p className="field-hint">No hay solicitudes pendientes.</p> : null}
          {pending.map((request) => (
            <RequestReview
              key={request.id}
              request={request}
              plan={overview.plans.find((plan) => plan.code === request.plan_code)}
              onResolved={refresh}
            />
          ))}
          {resolved.length ? (
            <details className="roster-list">
              <summary>Últimas resueltas</summary>
              <ul className="settings-list platform-history">
                {resolved.map((item) => (
                  <li key={item.id}>{item.status === "approved" ? "Aprobada" : "Rechazada"} · {item.institution_name ?? (item.requester_name || item.requester_email)}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}

      {tab === "plans" ? (
        <div className="platform-list">
          {overview.plans.map((plan) => <PlanEditor key={plan.code} plan={plan} onSaved={refresh} />)}
          <PaymentInstructionsForm text={overview.summary.paymentInstructions} onSaved={refresh} />
        </div>
      ) : null}

      {tab === "subscriptions" ? (
        <div className="platform-list">
          {data && !data.subscriptions.length ? <p className="field-hint">Todavía no hay planes asignados.</p> : null}
          {data?.subscriptions.map((item) => (
            <SubscriptionEditor key={`${item.school_id}-${item.plan_code}-${item.ends_on}-${item.seats}`} subscription={item} plans={overview.plans} onSaved={refresh} />
          ))}
        </div>
      ) : null}
    </article>
  );
}
