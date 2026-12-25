import { describe, expect, it } from "vitest";
import { availablePeriods, optionalNumber, periodEnd, periodStart, planFeatures, priceText, usageText } from "./plan-text";

const plan = { is_free: false, monthly_price: null, yearly_price: null };
const clean = (text: string) => text.replace(/\s/g, " ");

describe("precio", () => {
  it("nunca inventa: sin precio, se consulta", () => {
    expect(priceText(plan)).toBe("Consultar");
    expect(priceText({ ...plan, is_free: true })).toBe("Gratis");
    expect(clean(priceText({ ...plan, monthly_price: 4990 }))).toBe("$4.990 al mes");
    expect(clean(priceText({ ...plan, monthly_price: 4990, yearly_price: 49900 }))).toBe("$4.990 al mes o $49.900 al año");
  });

  it("ofrece solo los períodos con precio, o ambos si se consulta", () => {
    expect(availablePeriods({ monthly_price: null, yearly_price: 1000 })).toEqual(["year"]);
    expect(availablePeriods(plan)).toEqual(["month", "year"]);
  });
});

describe("límites", () => {
  it("los describe según a quién va dirigido", () => {
    expect(planFeatures({ audience: "personal", max_courses: 1, seats: null })).toEqual(["Hasta 1 curso vigente"]);
    expect(planFeatures({ audience: "institution", max_courses: null, seats: 20 })).toEqual([
      "Hasta 20 personas en el equipo", "Cursos vigentes sin límite por docente",
    ]);
  });

  it("resume el uso, aunque supere el límite", () => {
    const current = { code: "gratis", name: "Gratis", source: "free" as const, schoolName: null, endsOn: null };
    expect(usageText({ plan: { ...current, maxCourses: 2 }, activeCourses: 3 })).toBe("3 de 2 cursos vigentes");
    expect(usageText({ plan: { ...current, maxCourses: null }, activeCourses: 1 })).toBe("1 curso vigente, sin límite");
  });
});

describe("término del período", () => {
  it.each([
    ["2026-12-25", "month", "2027-01-24"],
    ["2026-12-25", "year", "2027-12-24"],
    ["2026-03-01", "month", "2026-03-31"],
    ["2027-01-31", "month", "2027-02-28"],
    ["2028-02-29", "year", "2029-02-28"],
  ] as const)("%s + %s → %s", (from, period, expected) => {
    expect(periodEnd(from, period)).toBe(expected);
  });
});

describe("inicio del período", () => {
  it("una renovación anticipada parte al día siguiente del término vigente", () => {
    expect(periodStart("2026-12-25", null)).toBe("2026-12-25");
    expect(periodStart("2026-12-25", "2026-12-31")).toBe("2027-01-01");
    expect(periodStart("2026-12-25", "2026-12-24")).toBe("2026-12-25");
    expect(periodEnd(periodStart("2026-12-25", "2026-12-31"), "month")).toBe("2027-01-31");
  });
});

describe("números de formulario", () => {
  it("acepta miles con punto y vacío; rechaza el resto", () => {
    expect(optionalNumber("4.990", 10_000)).toBe(4990);
    expect(optionalNumber(" $ 12.000 ", 12_000)).toBe(12000);
    expect(optionalNumber("", 10)).toBeNull();
    for (const value of ["0", "-3", "2,5", "abc", "11"]) expect(() => optionalNumber(value, 10), value).toThrow("enteros");
  });
});
