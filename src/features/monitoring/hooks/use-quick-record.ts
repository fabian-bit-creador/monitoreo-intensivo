"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createLimiter } from "@/lib/limiter";
import type { ClassSession, SessionMetrics, Student } from "@/types/monitoring";
import type { MonitoringCommand } from "../lib/commands";
import { planQuickMark, QUICK_MARKS, type RecordCommand } from "../lib/quick-record";
import type { SaveResult } from "./use-monitoring-store";

/** Un registro que todavía no confirma el servidor. */
export type QuickTask = {
  id: number;
  batchId: number;
  sessionId: number;
  studentId: string;
  studentName: string;
  label: string;
  command: RecordCommand;
  wasAbsent: boolean;
  status: "saving" | "failed";
  error: string;
};

type UndoStep = { observationId: number | null; sessionId: number; studentId: string; wasAbsent: boolean };
type QuickBatch = { id: number; sessionId: number; label: string; steps: UndoStep[] };

export type PendingStatus = QuickTask["status"];

type QuickRecordInput = {
  save: <C extends MonitoringCommand>(command: C) => Promise<SaveResult<C>>;
  session: ClassSession | null;
  metrics: SessionMetrics | null;
  round: number;
  /** La base permite anular un registro. */
  canUndo: boolean;
  notify: (message: string) => void;
  onError: (message: string) => void;
};

const MAX_PARALLEL = 6;
const MAX_UNDO = 20;
/** Lo que tarda la pantalla en mostrar un registro ya guardado, con holgura. */
const REPAINT_MS = 300;

/**
 * Registro rápido (ADR 0007): cada toque se guarda por su cuenta, sin bloquear
 * a los demás. Los toques sobre un mismo estudiante conservan su orden. Lo que
 * no se pudo guardar queda en una lista para reintentar.
 */
export function useQuickRecord({ save, session, metrics, round, canUndo, notify, onError }: QuickRecordInput) {
  const [enabled, setEnabled] = useState(false);
  const [markId, setMarkId] = useState("C");
  const [tasks, setTasks] = useState<QuickTask[]>([]);
  const [batches, setBatches] = useState<QuickBatch[]>([]);
  const [undoing, setUndoing] = useState(false);
  const counter = useRef(0);
  const limited = useRef(createLimiter(MAX_PARALLEL));
  const lastByStudent = useRef(new Map<string, Promise<void>>());
  const sending = useRef(new Map<string, RecordCommand>());

  const failed = useMemo(() => tasks.filter((task) => task.status === "failed"), [tasks]);
  const savingCount = tasks.length - failed.length;
  const pending = useMemo(
    () => new Map<string, PendingStatus>(
      tasks.filter((task) => task.sessionId === session?.id).map((task) => [task.studentId, task.status]),
    ),
    [session, tasks],
  );
  const option = QUICK_MARKS.find((item) => item.id === markId) ?? QUICK_MARKS[0];

  // Cerrar la pestaña con registros sin guardar los perdería.
  useEffect(() => {
    if (!tasks.length) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [tasks.length]);

  function addUndoStep(task: QuickTask, step: UndoStep) {
    setBatches((current) => {
      const known = current.find((batch) => batch.id === task.batchId);
      const next = known
        ? current.map((batch) => (batch === known ? { ...batch, steps: [...batch.steps, step] } : batch))
        : [...current, { id: task.batchId, sessionId: task.sessionId, label: `${task.studentName}: ${task.label}`, steps: [step] }];
      return next.sort((first, second) => first.id - second.id).slice(-MAX_UNDO);
    });
  }

  async function run(task: QuickTask) {
    const key = `${task.sessionId}:${task.studentId}`;
    const previous = lastByStudent.current.get(key) ?? Promise.resolve();
    const settle = () => {
      if (sending.current.get(key) === task.command) sending.current.delete(key);
    };
    sending.current.set(key, task.command);
    const current = previous.then(async () => {
      const outcome = await limited.current(() => save(task.command));
      if (!outcome.ok) {
        settle();
        setTasks((list) => list.map((item) => (
          item.id === task.id ? { ...item, status: "failed", error: outcome.message } : item
        )));
        return;
      }
      window.setTimeout(settle, REPAINT_MS);
      setTasks((list) => list.filter((item) => item.id !== task.id));
      const observationId = task.command.type === "addObservation"
        ? (outcome.result as { observationId?: number } | null)?.observationId ?? null
        : null;
      // Sin la fila confirmada no hay qué anular: se omite de «Deshacer».
      if (task.command.type === "addObservation" && observationId === null) return;
      addUndoStep(task, {
        observationId, sessionId: task.sessionId, studentId: task.studentId, wasAbsent: task.wasAbsent,
      });
    });
    lastByStudent.current.set(key, current);
    await current;
    if (lastByStudent.current.get(key) === current) lastByStudent.current.delete(key);
  }

  function apply(students: Student[]) {
    if (!session || !metrics || session.status !== "active") return;
    const batchId = ++counter.current;
    const planned: QuickTask[] = [];
    const onTheWay = new Map(students.flatMap((student) => {
      const command = sending.current.get(`${session.id}:${student.id}`);
      return command ? [[student.id, command] as const] : [];
    }));
    for (const student of students) {
      const plan = planQuickMark(option.mark, student, {
        sessionId: session.id, round, latest: metrics.latest, presenceMap: metrics.presenceMap, sending: onTheWay,
      });
      if ("skip" in plan) {
        if (students.length === 1) notify(plan.skip);
        continue;
      }
      planned.push({
        id: ++counter.current,
        batchId,
        sessionId: session.id,
        studentId: student.id,
        studentName: student.displayName,
        label: plan.label,
        command: plan.command,
        wasAbsent: plan.wasAbsent,
        status: "saving",
        error: "",
      });
    }
    if (!planned.length) return;
    const ids = new Set(planned.map((task) => task.studentId));
    setTasks((current) => [
      // Un toque nuevo reemplaza al que no se pudo guardar.
      ...current.filter((task) => !(task.status === "failed" && task.sessionId === session.id && ids.has(task.studentId))),
      ...planned,
    ]);
    planned.forEach((task) => void run(task));
  }

  function retry() {
    setTasks((current) => current.map((task) => (
      task.status === "failed" ? { ...task, status: "saving", error: "" } : task
    )));
    failed.forEach((task) => void run(task));
  }

  function discard() {
    setTasks((current) => current.filter((task) => task.status !== "failed"));
  }

  const undoable = canUndo && session?.status === "active"
    ? batches.filter((batch) => batch.sessionId === session.id).at(-1) ?? null
    : null;

  async function undo() {
    if (!undoable || undoing) return;
    const batch = undoable;
    setUndoing(true);
    // Tras deshacer, el mismo estado se puede volver a registrar.
    batch.steps.forEach((step) => sending.current.delete(`${step.sessionId}:${step.studentId}`));
    const outcomes = await Promise.all(batch.steps.map(async (step): Promise<{ step: UndoStep; message: string }> => {
      const { observationId, sessionId, studentId, wasAbsent } = step;
      if (observationId !== null) {
        const voided = await limited.current(() => save({ type: "voidObservation", observationId }));
        if (!voided.ok) return { step, message: voided.message };
        if (!wasAbsent) return { step, message: "" };
      }
      const restored = await limited.current(() => save({
        type: "setPresence", sessionId, studentId, present: !wasAbsent,
      }));
      // La observación ya se anuló: solo queda pendiente la asistencia.
      return { step: { ...step, observationId: null }, message: restored.ok ? "" : restored.message };
    }));
    setUndoing(false);
    const left = outcomes.filter((outcome) => outcome.message);
    setBatches((current) => current.flatMap((item) => {
      if (item.id !== batch.id) return [item];
      return left.length ? [{ ...item, steps: left.map((outcome) => outcome.step) }] : [];
    }));
    if (left.length) onError(left[0].message);
    else notify(batch.steps.length === 1 ? `Deshecho · ${batch.label}` : `Deshecho · ${batch.steps.length} registros`);
  }

  return {
    enabled,
    setEnabled,
    option,
    setMarkId,
    apply,
    pending,
    failed,
    savingCount,
    retry,
    discard,
    undoable: undoable
      ? { label: undoable.steps.length === 1 ? undoable.label : `${undoable.steps.length} registros` }
      : null,
    undo,
    undoing,
  };
}

export type QuickRecord = ReturnType<typeof useQuickRecord>;
