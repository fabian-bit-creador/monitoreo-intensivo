import type { BillingPeriod, Plan, PlanSummary } from "./plans-service";

const PESOS = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });

export const PERIOD_LABELS: Record<BillingPeriod, string> = { month: "Mensual", year: "Anual" };

export function longDate(value: string) {
  return new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${value}T12:00:00Z`));
}

/** Nunca inventa un precio: si falta, se consulta. */
export function priceText(plan: Pick<Plan, "is_free" | "monthly_price" | "yearly_price">) {
  if (plan.is_free) return "Gratis";
  const prices = [
    plan.monthly_price ? `${PESOS.format(plan.monthly_price)} al mes` : "",
    plan.yearly_price ? `${PESOS.format(plan.yearly_price)} al año` : "",
  ].filter(Boolean);
  return prices.length ? prices.join(" o ") : "Consultar";
}

const amount = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

export function planFeatures(plan: Pick<Plan, "audience" | "max_courses" | "seats">) {
  const courses = plan.max_courses === null
    ? "Cursos vigentes sin límite"
    : `Hasta ${amount(plan.max_courses, "curso vigente", "cursos vigentes")}`;
  if (plan.audience === "personal") return [courses];
  return [
    plan.seats === null ? "Docentes sin límite" : `Hasta ${amount(plan.seats, "persona", "personas")} en el equipo`,
    `${courses} por docente`,
  ];
}

/** Períodos que se pueden pedir: los que tienen precio o, sin precios, ambos. */
export function availablePeriods(plan: Pick<Plan, "monthly_price" | "yearly_price">): BillingPeriod[] {
  const periods: BillingPeriod[] = [];
  if (plan.monthly_price) periods.push("month");
  if (plan.yearly_price) periods.push("year");
  return periods.length ? periods : ["month", "year"];
}

export function paymentUrl(plan: Pick<Plan, "monthly_payment_url" | "yearly_payment_url">, period: BillingPeriod) {
  return period === "month" ? plan.monthly_payment_url : plan.yearly_payment_url;
}

export function usageText({ plan, activeCourses }: Pick<PlanSummary, "plan" | "activeCourses">) {
  const used = amount(activeCourses, "curso vigente", "cursos vigentes");
  return plan?.maxCourses ? `${activeCourses} de ${amount(plan.maxCourses, "curso vigente", "cursos vigentes")}` : `${used}, sin límite`;
}

/** Último día vigente de un mes o un año que parte en `from`. */
export function periodEnd(from: string, period: BillingPeriod) {
  const [year, month, day] = from.split("-").map(Number);
  const months = period === "month" ? 1 : 12;
  const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
  const end = day > lastDay
    ? new Date(Date.UTC(year, month - 1 + months, lastDay))
    : new Date(Date.UTC(year, month - 1 + months, day - 1));
  return end.toISOString().slice(0, 10);
}

/** Día en que parte el período: hoy o, si renueva antes de vencer, cuando termina el actual. */
export function periodStart(today: string, currentEnd: string | null) {
  if (!currentEnd || currentEnd < today) return today;
  const next = new Date(`${currentEnd}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

export const MAX_COURSES = 500;
export const MAX_SEATS = 5000;
export const MAX_PRICE = 100_000_000;

/** Entero positivo de un campo de formulario; vacío es «sin límite». */
export function optionalNumber(value: FormDataEntryValue | null, max: number) {
  const text = String(value ?? "").replace(/[.\s$]/g, "");
  if (!text) return null;
  const number = Number(text);
  if (!Number.isInteger(number) || number < 1 || number > max) {
    throw new Error(`Usa números enteros entre 1 y ${max.toLocaleString("es-CL")}, o deja el campo vacío.`);
  }
  return number;
}
