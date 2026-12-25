import { sessionMetrics, sessionTeacherId } from "@/features/monitoring/lib/metrics";
import type {
  ClassSession,
  MonitoringCode,
  MonitoringState,
  Observation,
  SessionMetrics,
  Student,
} from "@/types/monitoring";

// Indicadores del curso (ADR 0007). Funciones puras: solo clases cerradas y
// siempre sobre la nómina que tenía cada clase.

export type PeriodId = "last5" | "last10" | "days30" | "all";

export const PERIODS: Array<{ id: PeriodId; label: string }> = [
  { id: "last5", label: "Últimas 5 clases" },
  { id: "last10", label: "Últimas 10 clases" },
  { id: "days30", label: "Últimos 30 días" },
  { id: "all", label: "Todas las clases" },
];

export type ClassResult = { session: ClassSession; metrics: SessionMetrics };

/** Porcentaje entero, o null si no hay sobre qué calcularlo. */
export function percent(part: number, total: number) {
  return total > 0 ? Math.round((part / total) * 100) : null;
}

function groupBySession<T extends { sessionId: number }>(rows: T[]) {
  const groups = new Map<number, T[]>();
  rows.forEach((row) => {
    const group = groups.get(row.sessionId);
    if (group) group.push(row);
    else groups.set(row.sessionId, [row]);
  });
  return groups;
}

/** Clases cerradas del curso, de la más antigua a la más reciente. */
export function closedClasses(state: MonitoringState, courseId: string, teacherId: string): ClassResult[] {
  const students = state.students.filter((student) => student.courseId === courseId);
  const presence = groupBySession(state.sessionStudents);
  const observations = groupBySession(state.observations);
  return state.sessions
    .filter((session) => (
      session.courseId === courseId && sessionTeacherId(session) === teacherId && session.status === "closed"
    ))
    .sort((first, second) => first.date.localeCompare(second.date) || first.id - second.id)
    .map((session) => ({
      session,
      metrics: sessionMetrics(session, students, presence.get(session.id) ?? [], observations.get(session.id) ?? []),
    }));
}

function daysBefore(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() - days);
  return value.toISOString().slice(0, 10);
}

/** Clases del período y las del período anterior equivalente, para comparar. */
export function selectPeriod(classes: ClassResult[], period: PeriodId, today: string) {
  if (period === "all") return { current: classes, previous: [] as ClassResult[] };
  if (period === "days30") {
    const from = daysBefore(today, 30);
    const previousFrom = daysBefore(today, 60);
    return {
      current: classes.filter(({ session }) => session.date > from),
      previous: classes.filter(({ session }) => session.date > previousFrom && session.date <= from),
    };
  }
  const size = period === "last5" ? 5 : 10;
  return {
    current: classes.slice(-size),
    previous: classes.slice(-size * 2, -size),
  };
}

export type CourseSummary = {
  classes: number;
  enrolled: number;
  present: number;
  observed: number;
  counts: Record<MonitoringCode, number>;
  startedInI: number;
  progressed: number;
  /** Observados ÷ presentes. */
  coverage: number | null;
  /** C ÷ observados: a quien no se observó no se le cuenta como «no logrado». */
  achievement: number | null;
  /** I ÷ observados. */
  needsStart: number | null;
  /** Presentes ÷ nómina. */
  attendance: number | null;
  /** Pasaron de I a R o C ÷ quienes estuvieron en I. */
  progression: number | null;
};

export function summarize(classes: ClassResult[]): CourseSummary {
  const counts = { I: 0, R: 0, C: 0 };
  let enrolled = 0;
  let present = 0;
  let observed = 0;
  let startedInI = 0;
  let progressed = 0;
  classes.forEach(({ metrics }) => {
    enrolled += metrics.roster.length;
    present += metrics.present.length;
    observed += metrics.observed;
    counts.I += metrics.counts.I;
    counts.R += metrics.counts.R;
    counts.C += metrics.counts.C;
    progressed += metrics.progressed;
    const inI = new Set(metrics.sessionObs.filter((row) => row.code === "I").map((row) => row.studentId));
    startedInI += metrics.present.filter((student) => inI.has(student.id)).length;
  });
  return {
    classes: classes.length,
    enrolled,
    present,
    observed,
    counts,
    startedInI,
    progressed,
    coverage: percent(observed, present),
    achievement: percent(counts.C, observed),
    needsStart: percent(counts.I, observed),
    attendance: percent(present, enrolled),
    progression: percent(progressed, startedInI),
  };
}

export type Learning = {
  key: string;
  criterion: string;
  module: string;
  lastDate: string;
  summary: CourseSummary;
};

const normalize = (text: string) => text.trim().replace(/\s+/g, " ").toLocaleLowerCase("es");

/**
 * Agrupa las clases que comparten módulo y criterio de éxito. La definición de
 * oportunidades (presentes) y observaciones es la que propuso Diego en el PR #20.
 * Primero, los de menor logro comprobado.
 */
export function learningResults(classes: ClassResult[]): Learning[] {
  const groups = new Map<string, ClassResult[]>();
  classes.forEach((item) => {
    const { module, successCriteria, objective } = item.session;
    const key = JSON.stringify([normalize(module), normalize(successCriteria || objective)]);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  });
  return [...groups].map(([key, items]) => {
    const last = items[items.length - 1].session;
    return {
      key,
      criterion: (last.successCriteria || last.objective).trim(),
      module: last.module.trim(),
      lastDate: last.date,
      summary: summarize(items),
    };
  }).sort((first, second) => (
    (first.summary.achievement ?? 101) - (second.summary.achievement ?? 101)
    || second.lastDate.localeCompare(first.lastDate)
  ));
}

export type StudentCell =
  | { sessionId: number; state: MonitoringCode; progress: number | null; rows: Observation[] }
  /** Presente sin registro, ausente, o fuera de la nómina de esa clase. */
  | { sessionId: number; state: "empty" | "absent" | "out" };

export type StudentResult = {
  student: Student;
  cells: StudentCell[];
  classes: number;
  attended: number;
  observed: number;
  achieved: number;
  support: string | null;
};

const isObserved = (cell: StudentCell): cell is Extract<StudentCell, { rows: Observation[] }> => "rows" in cell;

/**
 * Motivo por el que conviene mirar a un estudiante primero, o null. Son reglas
 * fijas y visibles: no califican ni predicen.
 */
export function supportReason(cells: StudentCell[]): string | null {
  const enrolled = cells.filter((cell) => cell.state !== "out");
  const observed = enrolled.filter(isObserved);
  const lastTwo = observed.slice(-2);
  if (lastTwo.length === 2 && lastTwo.every((cell) => cell.state === "I")) {
    return "Terminó en I en sus dos últimas clases observadas";
  }
  const lastThree = observed.slice(-3);
  if (lastThree.length === 3 && lastThree.every((cell) => cell.state !== "C")) {
    return "Sin C en sus tres últimas clases observadas";
  }
  const attended = enrolled.filter((cell) => cell.state !== "absent");
  let unseen = 0;
  while (unseen < attended.length && !isObserved(attended[attended.length - 1 - unseen])) unseen += 1;
  if (unseen >= 2) return `Presente sin registro en sus ${unseen} últimas clases`;
  const absences = enrolled.length - attended.length;
  if (enrolled.length >= 3 && absences * 2 >= enrolled.length) {
    return `Ausente en ${absences} de ${enrolled.length} clases`;
  }
  return null;
}

/** Trayectoria de cada estudiante activo del curso, en orden de lista. */
export function studentResults(classes: ClassResult[], students: Student[], courseId: string): StudentResult[] {
  const rowsBySession = classes.map(({ metrics }) => {
    const rows = new Map<string, Observation[]>();
    metrics.sessionObs.forEach((row) => rows.set(row.studentId, [...(rows.get(row.studentId) ?? []), row]));
    return rows;
  });
  return students
    .filter((student) => student.courseId === courseId && student.active)
    .sort((first, second) => (first.number ?? Infinity) - (second.number ?? Infinity))
    .map((student) => {
      const cells = classes.map(({ session, metrics }, index): StudentCell => {
        const present = metrics.presenceMap.get(student.id);
        if (present === undefined) return { sessionId: session.id, state: "out" };
        if (!present) return { sessionId: session.id, state: "absent" };
        const last = metrics.latest.get(student.id);
        if (!last) return { sessionId: session.id, state: "empty" };
        return {
          sessionId: session.id,
          state: last.code,
          progress: last.progress,
          rows: rowsBySession[index].get(student.id) ?? [],
        };
      });
      const enrolled = cells.filter((cell) => cell.state !== "out");
      return {
        student,
        cells,
        classes: enrolled.length,
        attended: enrolled.filter((cell) => cell.state !== "absent").length,
        observed: cells.filter(isObserved).length,
        achieved: cells.filter((cell) => cell.state === "C").length,
        support: supportReason(cells),
      };
    });
}

/** Diferencia en puntos porcentuales, solo si ambos períodos tienen el dato. */
export function pointsDifference(current: number | null, previous: number | null) {
  return current === null || previous === null ? null : current - previous;
}
