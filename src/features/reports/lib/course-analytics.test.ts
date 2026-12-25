import { describe, expect, it } from "vitest";
import type { MonitoringCode, MonitoringState } from "@/types/monitoring";
import { COURSE_ID, OTHER_COURSE_ID, TEACHER_ID, buildSession, buildState, presenceRows } from "@/features/monitoring/lib/test-fixtures";
import {
  closedClasses,
  learningResults,
  percent,
  pointsDifference,
  selectPeriod,
  studentResults,
  summarize,
  supportReason,
  type StudentCell,
} from "./course-analytics";

type ClassInput = {
  date?: string;
  /** Estado final de a, b, c, d: código, «-» sin registro, «x» ausente, «I>C» con historia. */
  marks: string[];
  criterion?: string;
  module?: string;
  overrides?: Partial<MonitoringState["sessions"][number]>;
};

/** Curso ficticio con a, b, c y d y las clases indicadas. */
function course(classes: ClassInput[]): MonitoringState {
  const state = buildState();
  let id = 0;
  classes.forEach(({ date, marks, criterion = "Criterio", module = "Módulo", overrides }, index) => {
    const sessionId = index + 1;
    const ids = ["a", "b", "c", "d"].slice(0, marks.length);
    state.sessions.push(buildSession({
      id: sessionId, status: "closed", date: date ?? `2026-03-${String(sessionId).padStart(2, "0")}`, successCriteria: criterion, module, ...overrides,
    }));
    state.sessionStudents.push(...presenceRows(sessionId, ids, ids.filter((_, position) => marks[position] === "x")));
    marks.forEach((mark, position) => {
      if (mark === "x" || mark === "-") return;
      mark.split(">").forEach((code) => state.observations.push({
        id: ++id, sessionId, studentId: ids[position], round: 1, code: code as MonitoringCode,
        progress: code === "R" ? 50 : null, note: null, createdAt: "2026-03-01T00:00:00.000Z",
      }));
    });
  });
  return state;
}
const classesOf = (state: MonitoringState) => closedClasses(state, COURSE_ID, TEACHER_ID);

describe("clases que cuentan", () => {
  it("solo cerradas, del curso y del docente, en orden de fecha", () => {
    const state = course([
      { marks: ["C"], date: "2026-03-20" },
      { marks: ["C"], date: "2026-03-05" },
      { marks: ["C"], overrides: { status: "active" } },
      { marks: ["C"], overrides: { courseId: OTHER_COURSE_ID } },
      { marks: ["C"], overrides: { teacherId: "otro" } },
    ]);
    expect(classesOf(state).map(({ session }) => session.id)).toEqual([2, 1]);
  });
});

describe("resumen del período", () => {
  it("suma entre clases y no cuenta como «no logrado» a quien no se observó", () => {
    const summary = summarize(classesOf(course([
      { marks: ["C", "I", "-", "x"] },
      { marks: ["I>C", "I>R", "C", "C"] },
    ])));
    expect(summary).toMatchObject({
      classes: 2,
      enrolled: 8,
      present: 7,
      observed: 6,
      counts: { I: 1, R: 1, C: 4 },
      coverage: 86,
      achievement: 67,
      needsStart: 17,
      attendance: 88,
      startedInI: 3,
      progressed: 2,
      progression: 67,
    });
  });

  it("sin datos no inventa un 0 %", () => {
    expect(summarize([])).toMatchObject({ coverage: null, achievement: null, attendance: null, progression: null });
    expect(summarize(classesOf(course([{ marks: ["-", "-"] }])))).toMatchObject({ coverage: 0, achievement: null });
    expect(percent(0, 0)).toBeNull();
    expect(pointsDifference(50, null)).toBeNull();
    expect(pointsDifference(50, 62)).toBe(-12);
  });

  it("no lo altera una baja o un cambio posterior en la nómina", () => {
    const state = course([{ marks: ["C", "I"] }]);
    const before = summarize(classesOf(state));
    state.students = state.students.map((student) => (student.id === "a" ? { ...student, active: false } : student));
    expect(summarize(classesOf(state))).toEqual(before);
  });
});

describe("período", () => {
  const classes = classesOf(course(Array.from({ length: 12 }, () => ({ marks: ["C"] }))));
  const ids = (rows: typeof classes) => rows.map(({ session }) => session.id);

  it("compara con las clases inmediatamente anteriores", () => {
    const { current, previous } = selectPeriod(classes, "last5", "2026-03-31");
    expect([ids(current), ids(previous)]).toEqual([[8, 9, 10, 11, 12], [3, 4, 5, 6, 7]]);
    expect(ids(selectPeriod(classes, "last10", "2026-03-31").previous)).toEqual([1, 2]);
    expect(selectPeriod(classes, "all", "2026-03-31")).toMatchObject({ current: classes, previous: [] });
  });

  it("30 días cruza el cambio de mes sin repetir clases", () => {
    const rows = classesOf(course([
      { marks: ["C"], date: "2026-02-10" }, { marks: ["C"], date: "2026-03-01" }, { marks: ["C"], date: "2026-03-02" }, { marks: ["C"], date: "2026-03-31" },
    ]));
    const { current, previous } = selectPeriod(rows, "days30", "2026-03-31");
    expect([ids(current), ids(previous)]).toEqual([[3, 4], [1, 2]]);
  });
});

describe("aprendizajes", () => {
  it("agrupa por módulo y criterio, sin fijarse en mayúsculas ni espacios, y parte por el menor logro", () => {
    const results = learningResults(classesOf(course([
      { marks: ["C", "C"], criterion: "Idea clara" },
      { marks: ["I", "C"], criterion: "Usa  conectores" },
      { marks: ["I", "I"], criterion: "usa conectores " },
      { marks: ["-", "-"], criterion: "Sin observar" },
      { marks: ["C", "C"], criterion: "Idea clara", module: "Otro módulo" },
    ])));
    expect(results.map(({ criterion, module, summary }) => [criterion, module, summary.classes, summary.achievement])).toEqual([
      ["usa conectores", "Módulo", 2, 25],
      ["Idea clara", "Otro módulo", 1, 100],
      ["Idea clara", "Módulo", 1, 100],
      ["Sin observar", "Módulo", 1, null],
    ]);
  });

  it("sin criterio usa el objetivo", () => {
    const [result] = learningResults(classesOf(course([{ marks: ["C"], criterion: "" }])));
    expect(result.criterion).toBe("Objetivo");
  });
});

describe("estudiantes que requieren apoyo", () => {
  const cells = (marks: string): StudentCell[] => [...marks].map((mark, sessionId) => (
    mark === "-" ? { sessionId, state: "empty" }
      : mark === "x" ? { sessionId, state: "absent" }
        : mark === "." ? { sessionId, state: "out" }
          : { sessionId, state: mark as MonitoringCode, progress: null, rows: [] }
  ));

  it.each([
    ["CII", "Terminó en I en sus dos últimas clases observadas"],
    ["I-xI", "Terminó en I en sus dos últimas clases observadas"],
    ["RIR", "Sin C en sus tres últimas clases observadas"],
    ["C--", "Presente sin registro en sus 2 últimas clases"],
    ["-x-", "Presente sin registro en sus 2 últimas clases"],
    ["Cxx", "Ausente en 2 de 3 clases"],
    ["CxCx", "Ausente en 2 de 4 clases"],
    ["CC", null],
    ["I", null],
    ["RR", null],
    ["--C", null],
    ["C-", null],
    ["xx", null],
    ["..Cx", null],
    ["IIC", null],
    ["", null],
  ])("%s → %s", (marks, expected) => {
    expect(supportReason(cells(marks))).toBe(expected);
  });

  it("arma la trayectoria de los estudiantes activos, en orden de lista", () => {
    const state = course([{ marks: ["I>C", "x"] }, { marks: ["R", "-", "C"] }]);
    const results = studentResults(classesOf(state), state.students, COURSE_ID);

    expect(results.map(({ student }) => student.id)).toEqual(["a", "b", "c", "d"]);
    expect(results.map((row) => row.cells.map((cell) => cell.state))).toEqual([
      ["C", "R"], ["absent", "empty"], ["out", "C"], ["out", "out"],
    ]);
    expect(results[0]).toMatchObject({ classes: 2, attended: 2, observed: 2, achieved: 1, support: null });
    expect(results[0].cells[0]).toMatchObject({ rows: [{ code: "I" }, { code: "C" }] });
    expect(results[2]).toMatchObject({ classes: 1, attended: 1 });
  });
});
