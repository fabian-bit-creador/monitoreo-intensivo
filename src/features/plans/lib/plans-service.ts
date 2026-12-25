import { toRepositoryError } from "@/features/monitoring/repositories/supabase-monitoring-repository";
import { getSupabaseClient } from "@/lib/supabase";

// Planes y suscripciones (ADR 0008). Las reglas y permisos están en la base.

export type BillingPeriod = "month" | "year";

export type Plan = {
  code: string;
  name: string;
  description: string;
  audience: "personal" | "institution";
  is_free: boolean;
  published: boolean;
  max_courses: number | null;
  seats: number | null;
  monthly_price: number | null;
  yearly_price: number | null;
  monthly_payment_url: string | null;
  yearly_payment_url: string | null;
};

export type PlanRequest = {
  id: string;
  plan_code: string;
  billing_period: BillingPeriod;
  status: "pending" | "approved" | "rejected" | "cancelled";
  reply: string;
};

export type PlanSummary = {
  platformAdmin: boolean;
  plan: {
    code: string;
    name: string;
    source: "personal" | "institution" | "free";
    schoolName: string | null;
    maxCourses: number | null;
    endsOn: string | null;
  } | null;
  activeCourses: number;
  expired: { name: string; endedOn: string } | null;
  paymentInstructions: string;
};

export type PlanOverview = { summary: PlanSummary; plans: Plan[]; lastRequest: PlanRequest | null };

export type PlatformRequest = PlanRequest & {
  seats: number | null;
  message: string;
  created_at: string;
  institution_name: string | null;
  requester_name: string;
  requester_email: string;
  /** Último día del mismo plan, si sigue vigente: es una renovación. */
  current_ends_on: string | null;
};

export type PlatformSubscription = {
  school_id: string;
  kind: "personal" | "institution";
  holder: string | null;
  contact_email: string | null;
  plan_code: string;
  seats: number | null;
  seats_used: number | null;
  starts_on: string;
  ends_on: string | null;
};

/** Función inexistente: la base todavía no tiene la migración. */
const MISSING_FUNCTION = "PGRST202";

export async function callRpc<T>(name: string, args: Record<string, unknown> = {}, operation: "read" | "write" = "write") {
  const { data, error } = await getSupabaseClient().rpc(name, args);
  if (error) throw toRepositoryError(error, operation);
  return data as T;
}

/** Plan de la cuenta, o null si la base todavía no admite planes. */
export async function loadPlanOverview(): Promise<PlanOverview | null> {
  const client = getSupabaseClient();
  const summary = await client.rpc("my_plan");
  if (summary.error?.code === MISSING_FUNCTION) return null;
  if (summary.error) throw toRepositoryError(summary.error, "read");
  const [plans, requests] = await Promise.all([
    client.from("plans").select(
      "code,name,description,audience,is_free,published,max_courses,seats,monthly_price,yearly_price,monthly_payment_url,yearly_payment_url",
    ).order("position").order("code"),
    client.from("plan_requests").select("id,plan_code,billing_period,status,reply").order("created_at", { ascending: false }).limit(1),
  ]);
  const failure = plans.error ?? requests.error;
  if (failure) throw toRepositoryError(failure, "read");
  return {
    summary: summary.data as PlanSummary,
    plans: (plans.data ?? []) as Plan[],
    lastRequest: (requests.data?.[0] as PlanRequest | undefined) ?? null,
  };
}

export type PlanRequestInput = {
  /** Lo genera quien pide: repetir el envío no crea otra solicitud. */
  id: string;
  planCode: string;
  period: BillingPeriod;
  schoolId: string | null;
  institutionName: string;
  seats: number | null;
  message: string;
};

export const requestPlan = (input: PlanRequestInput) => callRpc("request_plan", {
  p_id: input.id,
  p_plan_code: input.planCode,
  p_period: input.period,
  p_school_id: input.schoolId,
  p_institution_name: input.institutionName,
  p_seats: input.seats,
  p_message: input.message,
});

export const cancelPlanRequest = (id: string) => callRpc("cancel_plan_request", { p_id: id });

export async function loadPlatform() {
  const [requests, subscriptions] = await Promise.all([
    callRpc<PlatformRequest[]>("platform_requests", {}, "read"),
    callRpc<PlatformSubscription[]>("platform_subscriptions", {}, "read"),
  ]);
  return { requests, subscriptions };
}

export const savePlan = (plan: Plan) => callRpc("save_plan", {
  p_code: plan.code,
  p_name: plan.name,
  p_description: plan.description,
  p_published: plan.published,
  p_max_courses: plan.max_courses,
  p_seats: plan.seats,
  p_monthly_price: plan.monthly_price,
  p_yearly_price: plan.yearly_price,
  p_monthly_payment_url: plan.monthly_payment_url,
  p_yearly_payment_url: plan.yearly_payment_url,
});

export const savePaymentInstructions = (text: string) => callRpc("save_payment_instructions", { p_text: text });

export const resolvePlanRequest = (id: string, input: { approve: boolean; endsOn: string | null; seats: number | null; reply: string }) => (
  callRpc("resolve_plan_request", {
    p_id: id, p_approve: input.approve, p_ends_on: input.endsOn, p_seats: input.seats, p_reply: input.reply,
  })
);

export const updateSubscription = (schoolId: string, input: { planCode: string; seats: number | null; endsOn: string | null }) => (
  callRpc("update_subscription", {
    p_school_id: schoolId, p_plan_code: input.planCode, p_seats: input.seats, p_ends_on: input.endsOn,
  })
);
