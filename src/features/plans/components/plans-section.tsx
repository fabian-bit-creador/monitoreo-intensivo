"use client";

import { TeamCard } from "@/features/team/components/team-card";
import type { RemoteAccount } from "@/features/monitoring/repositories";
import { loadPlanOverview } from "@/features/plans/lib/plans-service";
import { useRemote } from "@/lib/use-remote";
import { PlanCard } from "./plan-card";
import { PlatformCard } from "./platform-card";

/** Plan, equipo y administración de planes, según los permisos de la cuenta (ADR 0008). */
export function PlansSection({ account }: { account: RemoteAccount }) {
  const { data, error, reload } = useRemote(loadPlanOverview);
  const managed = account.schools.filter((school) => school.kind === "institution" && school.role === "admin");
  if (error) return <div className="error-banner" role="alert">No fue posible leer tu plan. {error}</div>;
  // Cargando, o la base todavía no tiene la migración.
  if (!data) return null;
  return (
    <>
      <PlanCard overview={data} managedSchools={managed} onChanged={reload} />
      {managed.map((school) => <TeamCard key={school.id} school={school} currentUserId={account.userId} />)}
      {data.summary.platformAdmin ? <PlatformCard overview={data} onChanged={reload} /> : null}
    </>
  );
}
