import { describe, expect, it } from "vitest";
import type { MonitoringCode, Observation } from "@/types/monitoring";
import {
  markLabel,
  observedInRound,
  planQuickMark,
  QUICK_MARKS,
  recentClassPlans,
  studentsWithoutRecord,
  type QuickMark,
  type RecordCommand,
} from "./quick-record";
import { COURSE_ID, OTHER_COURSE_ID, buildSession, buildStudent, observationRows } from "./test-fixtures";

const ANA = buildStudent("a", 1);
const LUIS = buildStudent("b", 2);
const SOL = buildStudent("c", 3);

function context(overrides: { latest?: Observation[]; absent?: string[]; round?: number } = {}) {
  return {
    sessionId: 1,
    round: overrides.round ?? 1,
    latest: new Map((overrides.latest ?? []).map((item) => [item.studentId, item])),
    presenceMap: new Map((overrides.absent ?? []).map((id) => [id, false])),
  };
}
const code = (value: MonitoringCode, progress: number): QuickMark => ({ kind: "code", code: value, progress });

describe("marcas disponibles", () => {
  it("conserva I = 0 %, R = 25/50/70/90 % y C = 100 %, más Ausente", () => {
    expect(QUICK_MARKS.map(({ mark }) => (mark.kind === "code" ? [mark.code, mark.progress] : "ausente"))).toEqual([
      ["I", 0], ["R", 25], ["R", 50], ["R", 70], ["R", 90], ["C", 100], "ausente",
    ]);
    expect(QUICK_MARKS.map(({ mark }) => markLabel(mark))).toEqual(["I", "R 25%", "R 50%", "R 70%", "R 90%", "C", "Ausente"]);
  });
});

describe("qué hace un toque", () => {
  it("registra el estado elegido en el recorrido actual", () => {
    expect(planQuickMark(code("R", 70), ANA, context({ round: 2 }))).toMatchObject({
      command: { type: "addObservation", input: { sessionId: 1, studentId: "a", round: 2, code: "R", progress: 70 } },
      label: "R 70%",
      wasAbsent: false,
    });
  });

  it("no repite el mismo estado en el mismo recorrido, pero sí en otro", () => {
    const latest = observationRows([{ studentId: "a", code: "C" }]);
    expect(planQuickMark(code("C", 100), ANA, context({ latest }))).toEqual({ skip: "Estudiante a ya está en C" });
    expect(planQuickMark(code("C", 100), ANA, context({ latest, round: 2 }))).toHaveProperty("command");
  });

  it("lo que va en camino cuenta como hecho: un doble toque no duplica y una corrección rápida manda", () => {
    const send = (mark: QuickMark, sending?: RecordCommand) => planQuickMark(mark, ANA, {
      ...context({ latest: observationRows([{ studentId: "a", code: "C" }]) }),
      sending: sending ? new Map([["a", sending]]) : undefined,
    });
    const first = send(code("I", 0));
    if ("skip" in first) throw new Error(first.skip);
    expect(send(code("I", 0), first.command)).toHaveProperty("skip");
    // La pantalla todavía muestra C, pero «I» ya salió: volver a C es otro registro.
    expect(send(code("C", 100), first.command)).toHaveProperty("command");

    const absent = send({ kind: "absent" });
    if ("skip" in absent) throw new Error(absent.skip);
    expect(send({ kind: "absent" }, absent.command)).toEqual({ skip: "Estudiante a ya está ausente" });
    expect(send(code("C", 100), absent.command)).toMatchObject({ wasAbsent: true });
  });

  it("cambia el porcentaje de R aunque el código sea el mismo", () => {
    const latest = observationRows([{ studentId: "a", code: "R", progress: 25 }]);
    expect(planQuickMark(code("R", 50), ANA, context({ latest }))).toHaveProperty("command");
  });

  it("«Ausente» alterna, y recuerda que estaba ausente para poder deshacer", () => {
    expect(planQuickMark({ kind: "absent" }, ANA, context())).toMatchObject({
      command: { type: "setPresence", present: false }, label: "Ausente", wasAbsent: false,
    });
    expect(planQuickMark({ kind: "absent" }, ANA, context({ absent: ["a"] }))).toMatchObject({
      command: { type: "setPresence", present: true }, label: "Presente", wasAbsent: true,
    });
    expect(planQuickMark(code("C", 100), ANA, context({ absent: ["a"] }))).toMatchObject({ wasAbsent: true });
  });
});

describe("quiénes faltan", () => {
  const latest = new Map(observationRows([{ studentId: "a", code: "I" }]).map((item) => [item.studentId, item]));

  it("solo presentes sin ningún registro en la clase", () => {
    expect(studentsWithoutRecord([ANA, LUIS, SOL], latest, new Map([["c", false]]))).toEqual([LUIS]);
  });

  it("cuenta una vez a cada presente observado en el recorrido", () => {
    const rows = observationRows([
      { studentId: "a", code: "I" }, { studentId: "a", code: "C" }, { studentId: "b", code: "C", round: 2 }, { studentId: "c", code: "C" },
    ]);
    expect(observedInRound(rows, 1, 1, [ANA, LUIS])).toBe(1);
    expect(observedInRound(rows, 1, 2, [ANA, LUIS])).toBe(1);
    expect(observedInRound(rows, 2, 1, [ANA, LUIS])).toBe(0);
  });
});

describe("partir desde una clase anterior", () => {
  const session = (id: number, date: string, objective: string, courseId = COURSE_ID) => ({
    ...buildSession(), id, date, objective, courseId, module: "Unidad", successCriteria: "Criterio",
  });

  it("ofrece las más recientes del curso, sin repetir las iguales", () => {
    const plans = recentClassPlans([
      session(1, "2026-03-01", "Leer"),
      session(2, "2026-03-08", "Escribir"),
      session(3, "2026-03-15", " leer "),
      session(4, "2026-03-20", "Otro", OTHER_COURSE_ID),
    ], COURSE_ID);
    expect(plans.map((plan) => plan.sessionId)).toEqual([3, 2]);
  });

  it("respeta el máximo", () => {
    const sessions = Array.from({ length: 9 }, (_, index) => session(index + 1, "2026-03-01", `Objetivo ${index}`));
    expect(recentClassPlans(sessions, COURSE_ID, 4)).toHaveLength(4);
  });
});
