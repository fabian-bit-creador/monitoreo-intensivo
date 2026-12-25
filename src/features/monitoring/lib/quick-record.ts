import type { ClassSession, MonitoringCode, Observation, Student } from "@/types/monitoring";
import type { MonitoringCommand } from "./commands";

/** Lo que registra un toque con «Registro rápido» activo (ADR 0007). */
export type QuickMark =
  | { kind: "code"; code: MonitoringCode; progress: number }
  | { kind: "absent" };

export type QuickMarkOption = {
  id: string;
  /** Texto del botón. */
  label: string;
  /** Lo que lee un lector de pantalla. */
  name: string;
  mark: QuickMark;
};

export const QUICK_MARKS: QuickMarkOption[] = [
  { id: "I", label: "I", name: "I, requiere instrucciones", mark: { kind: "code", code: "I", progress: 0 } },
  ...[25, 50, 70, 90].map((progress) => ({
    id: `R${progress}`,
    label: `R ${progress}`,
    name: `R, en revisión, ${progress} %`,
    mark: { kind: "code" as const, code: "R" as const, progress },
  })),
  { id: "C", label: "C", name: "C, correcto", mark: { kind: "code", code: "C", progress: 100 } },
  { id: "absent", label: "Aus.", name: "Ausente", mark: { kind: "absent" } },
];

export function markLabel(mark: QuickMark) {
  if (mark.kind === "absent") return "Ausente";
  return mark.code === "R" ? `R ${mark.progress}%` : mark.code;
}

export type RecordCommand = Extract<MonitoringCommand, { type: "addObservation" | "setPresence" }>;

export type QuickPlan =
  | { skip: string }
  | {
      command: RecordCommand;
      label: string;
      /** Estaba ausente: al deshacer, vuelve a quedar ausente. */
      wasAbsent: boolean;
    };

type QuickContext = {
  sessionId: number;
  round: number;
  latest: Map<string, Observation>;
  presenceMap: Map<string, boolean>;
  /** Último registro en camino de cada estudiante: la pantalla aún no lo muestra. */
  sending?: Map<string, RecordCommand>;
};

/**
 * Qué hace un toque sobre un estudiante. Repetir el mismo estado en el mismo
 * recorrido no crea otro registro; tocar a un ausente con «Ausente» lo deja
 * presente. Lo que va en camino cuenta como hecho: un doble toque no duplica.
 */
export function planQuickMark(mark: QuickMark, student: Student, context: QuickContext): QuickPlan {
  const { sessionId, round, latest, presenceMap, sending } = context;
  const sent = sending?.get(student.id);
  const wasAbsent = sent
    ? sent.type === "setPresence" && !sent.present
    : presenceMap.get(student.id) === false;
  if (mark.kind === "absent") {
    if (sent?.type === "setPresence") {
      return { skip: `${student.displayName} ya está ${sent.present ? "presente" : "ausente"}` };
    }
    return {
      command: { type: "setPresence", sessionId, studentId: student.id, present: wasAbsent },
      label: wasAbsent ? "Presente" : "Ausente",
      wasAbsent,
    };
  }
  const current = sent?.type === "addObservation" ? sent.input : latest.get(student.id);
  if (!wasAbsent && current?.round === round && current.code === mark.code && current.progress === mark.progress) {
    return { skip: `${student.displayName} ya está en ${markLabel(mark)}` };
  }
  return {
    command: {
      type: "addObservation",
      input: { sessionId, studentId: student.id, round, code: mark.code, progress: mark.progress },
    },
    label: markLabel(mark),
    wasAbsent,
  };
}

/** Presentes sin ningún registro en la clase. */
export function studentsWithoutRecord(
  roster: Student[],
  latest: Map<string, Observation>,
  presenceMap: Map<string, boolean>,
) {
  return roster.filter((student) => !latest.has(student.id) && presenceMap.get(student.id) !== false);
}

/** Cuántos presentes ya se observaron en este recorrido. */
export function observedInRound(
  observations: Observation[],
  sessionId: number,
  round: number,
  present: Student[],
) {
  const ids = new Set(present.map((student) => student.id));
  return new Set(
    observations
      .filter((item) => item.sessionId === sessionId && item.round === round && ids.has(item.studentId))
      .map((item) => item.studentId),
  ).size;
}

export type ClassPlan = Pick<ClassSession, "module" | "objective" | "successCriteria"> & { sessionId: number; date: string };

/** Últimas clases distintas del curso, para no volver a escribir lo mismo. */
export function recentClassPlans(sessions: ClassSession[], courseId: string, limit = 6): ClassPlan[] {
  const seen = new Set<string>();
  const plans: ClassPlan[] = [];
  const recent = sessions
    .filter((session) => session.courseId === courseId)
    .sort((first, second) => second.date.localeCompare(first.date) || second.id - first.id);
  for (const { id, date, module, objective, successCriteria } of recent) {
    const key = JSON.stringify([module, objective, successCriteria].map((text) => text.trim().toLocaleLowerCase("es")));
    if (seen.has(key)) continue;
    seen.add(key);
    plans.push({ sessionId: id, date, module, objective, successCriteria });
    if (plans.length === limit) break;
  }
  return plans;
}
