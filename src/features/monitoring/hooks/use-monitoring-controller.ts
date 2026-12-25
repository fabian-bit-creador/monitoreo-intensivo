"use client";

import type { NewCourseOptions } from "@/features/courses/components/import-course-modal";
import type { RoomDraft } from "@/features/courses/components/room-designer";
import { useEffect, useMemo, useState } from "react";
import {
  DEFAULT_ROOM_TEMPLATE_ID,
  DEFAULT_TEACHER_ID,
  DEMO_COURSE_ID,
} from "@/config/app";
import {
  exportSessionExcel,
  exportSessionPdf,
} from "@/features/reports/lib/export-report";
import { downloadText } from "@/lib/download";
import type {
  AppView,
  MonitoringCode,
  MonitoringState,
  Observation,
  RosterEntry,
  Student,
} from "@/types/monitoring";
import { useMonitoringStore, type PersistenceStatus, type StoreRepository } from "./use-monitoring-store";
import { useQuickRecord } from "./use-quick-record";
import { SupabaseMonitoringRepository } from "../repositories/supabase-monitoring-repository";
import { backupFileName, createBackup } from "../lib/backup";
import type { CreateSessionInput } from "../lib/monitoring-service";
import {
  preferredSession,
  sessionMetrics,
  sessionRoomTemplateId,
  sessionTeacherId,
} from "../lib/metrics";

// Operativo: con al menos un estudiante activo y una plantilla de sala.
function hasRosterAndTemplate(data: MonitoringState, courseId: string) {
  return data.students.some((student) => student.courseId === courseId && student.active)
    && data.roomTemplates.some((template) => template.courseId === courseId);
}

// Si los datos cambian por completo (respaldo restaurado u otra pestaña), la
// elección anterior puede no existir: se usa la primera disponible.
function resolveTeacherId(data: MonitoringState | null, choice: string) {
  if (!data || data.teachers.some((teacher) => teacher.id === choice)) return choice;
  return (data.teachers.find((teacher) => teacher.active) ?? data.teachers[0])?.id ?? choice;
}

function resolveCourseId(data: MonitoringState | null, choice: string) {
  if (!data || data.courses.some((course) => course.id === choice && !course.archivedAt)) return choice;
  return (
    data.courses.find((course) => !course.archivedAt && hasRosterAndTemplate(data, course.id))
    ?? data.courses.find((course) => !course.archivedAt)
    ?? data.courses[0]
  )?.id ?? choice;
}

export function useMonitoringController(createRepository: () => StoreRepository) {
  const {
    repository,
    data,
    account,
    blocked,
    error,
    busy,
    persistence: storedPersistence,
    localBackup,
    reload,
    execute,
    save,
    run,
    restore,
    resetToDemo,
    listSavedCopies,
    deleteSavedCopy,
    setError,
    notice,
    setNotice,
  } = useMonitoringStore(createRepository);
  const [view, setView] = useState<AppView>("monitor");
  const [courseChoice, setCourseId] = useState(DEMO_COURSE_ID);
  const [teacherChoice, setSelectedTeacherId] = useState(DEFAULT_TEACHER_ID);
  const courseId = resolveCourseId(data, courseChoice);
  const selectedTeacherId = resolveTeacherId(data, teacherChoice);
  const [selectedTemplateId, setSelectedTemplateId] = useState(DEFAULT_ROOM_TEMPLATE_ID);
  const [activeSessionId, setActiveSessionId] = useState<number | null>(null);
  const [round, setRound] = useState(1);
  const [layoutMode, setLayoutMode] = useState<"map" | "list">("map");
  const [search, setSearch] = useState("");
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [note, setNote] = useState("");
  const [showSessionForm, setShowSessionForm] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [reorganizing, setReorganizing] = useState(false);
  const [movingStudent, setMovingStudent] = useState<Student | null>(null);
  const [toast, setToast] = useState("");

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const selectedTeacher = data?.teachers.find(
    (teacher) => teacher.id === selectedTeacherId,
  ) ?? data?.teachers[0] ?? null;
  const activeSession = data?.sessions.find(
    (session) =>
      session.id === activeSessionId
      && session.courseId === courseId
      && sessionTeacherId(session) === selectedTeacherId,
  ) ?? (data
    ? preferredSession(data.sessions, courseId, selectedTeacherId) ?? null
    : null);
  const activeRoomTemplateId = activeSession
    ? sessionRoomTemplateId(activeSession)
    : selectedTemplateId;
  const activeRoomTemplate = data?.roomTemplates.find(
    (template) => template.id === activeRoomTemplateId,
  ) ?? null;
  const activeRoomSlots = useMemo(
    () => data?.roomSlots.filter((slot) => slot.templateId === activeRoomTemplateId) ?? [],
    [activeRoomTemplateId, data],
  );
  const activeSeatAssignments = useMemo(
    () => data?.seatAssignments.filter(
      (assignment) => assignment.templateId === activeRoomTemplateId,
    ) ?? [],
    [activeRoomTemplateId, data],
  );
  const course = data?.courses.find((item) => item.id === courseId)
    ?? data?.courses[0]
    ?? null;
  const courseRoomTemplates = data?.roomTemplates.filter(
    (template) => template.courseId === courseId,
  ) ?? [];
  const courseStudents = useMemo(
    () => data?.students.filter((student) => student.courseId === courseId) ?? [],
    [courseId, data],
  );
  const readyCourseIds = useMemo(() => {
    if (!data) return new Set<string>();
    return new Set(
      data.courses
        .filter((item) => !item.archivedAt && hasRosterAndTemplate(data, item.id))
        .map((item) => item.id),
    );
  }, [data]);
  const courseReady = course ? readyCourseIds.has(course.id) : false;
  const metrics = useMemo(() => {
    if (!data || !activeSession) return null;
    return sessionMetrics(
      activeSession,
      data.students,
      data.sessionStudents,
      data.observations,
    );
  }, [activeSession, data]);
  // Con una clase abierta se muestra su nómina fotografiada, con el N° y el
  // nombre con que empezó; sin clase, los estudiantes activos del curso.
  const visibleStudents = useMemo(
    () => metrics?.roster ?? courseStudents.filter((student) => student.active),
    [courseStudents, metrics],
  );
  const filteredStudents = visibleStudents.filter((student) =>
    student.fullName.toLocaleLowerCase("es").includes(search.toLocaleLowerCase("es")),
  );
  const activeLatest = metrics?.latest ?? new Map<string, Observation>();

  const quick = useQuickRecord({
    save,
    session: activeSession,
    metrics,
    round,
    canUndo: account?.supportsUndo ?? true,
    notify: setToast,
    onError: setError,
  });
  // «Sincronizado» solo si no queda ningún registro rápido en camino o sin guardar.
  const persistence: PersistenceStatus = quick.failed.length
    ? { ...storedPersistence, state: "error" }
    : quick.savingCount && storedPersistence.mode === "remote"
      ? { ...storedPersistence, state: "saving" }
      : storedPersistence;

  function chooseTeacher(nextTeacherId: string) {
    if (!data) return;
    const nextSession = preferredSession(data.sessions, courseId, nextTeacherId);
    setSelectedTeacherId(nextTeacherId);
    setActiveSessionId(nextSession?.id ?? null);
    if (nextSession) setSelectedTemplateId(sessionRoomTemplateId(nextSession));
    setSelectedStudent(null);
    setView("monitor");
  }

  function chooseCourse(nextCourseId: string) {
    if (!data) return;
    const nextSession = preferredSession(data.sessions, nextCourseId, selectedTeacherId);
    const fallbackTemplate = data.roomTemplates.find(
      (template) => template.courseId === nextCourseId,
    );
    setCourseId(nextCourseId);
    setActiveSessionId(nextSession?.id ?? null);
    setSelectedTemplateId(
      nextSession
        ? sessionRoomTemplateId(nextSession)
        : fallbackTemplate?.id ?? DEFAULT_ROOM_TEMPLATE_ID,
    );
    setSelectedStudent(null);
  }

  function openSessionForm() {
    if (!courseReady) {
      setError("Este curso está pendiente de nómina y plantilla.");
      return;
    }
    setShowSessionForm(true);
  }

  async function createNewSession(input: CreateSessionInput) {
    // Si el servidor confirmó sin poder releer, la clase aparece al actualizarse.
    const result = await execute({ type: "createSession", input }, { onStaleSave: () => setShowSessionForm(false) });
    if (!result) return;
    setActiveSessionId(result.sessionId);
    setSelectedTemplateId(input.roomTemplateId);
    setRound(1);
    setView("monitor");
    setShowSessionForm(false);
    setToast("Sesión iniciada");
  }

  async function record(code: MonitoringCode, progress?: number) {
    if (!activeSession || !selectedStudent) return;
    const student = selectedStudent;
    const result = await execute({
      type: "addObservation",
      input: {
        sessionId: activeSession.id,
        studentId: student.id,
        round,
        code,
        progress,
        note,
      },
    }, {
      // Guardado en el servidor: la hoja se cierra igual que al confirmar.
      onStaleSave: () => {
        setSelectedStudent(null);
        setNote("");
      },
    });
    if (!result) return;
    setSelectedStudent(null);
    setNote("");
    setToast(`${student.displayName}: ${code}${code === "R" ? ` ${progress}%` : ""}`);
  }

  async function setStudentPresence(student: Student, present: boolean) {
    if (!activeSession) return;
    const result = await execute({
      type: "setPresence",
      sessionId: activeSession.id,
      studentId: student.id,
      present,
    });
    if (!result) return;
    setSelectedStudent(null);
    setToast(present
      ? `${student.displayName} marcado presente`
      : `${student.displayName} marcado ausente`);
  }

  async function moveTo(row: number | null, col: number | null) {
    if (!movingStudent) return;
    const result = await execute({
      type: "moveStudent",
      studentId: movingStudent.id,
      roomTemplateId: activeRoomTemplateId,
      row,
      col,
    });
    if (!result) return;
    setMovingStudent(null);
    setToast("Distribución actualizada");
  }

  function selectSeat(student: Student) {
    if (!activeSession && !reorganizing) {
      setShowSessionForm(true);
      return;
    }
    if (reorganizing) {
      if (!movingStudent) {
        setMovingStudent(student);
        return;
      }
      if (movingStudent.id === student.id) {
        setMovingStudent(null);
        return;
      }
      const target = activeSeatAssignments.find(
        (assignment) => assignment.studentId === student.id,
      );
      if (!target) {
        setError("El estudiante de destino no tiene un puesto asignado en esta plantilla.");
        return;
      }
      void moveTo(target.seatRow, target.seatCol);
      return;
    }
    if (activeSession?.status === "closed") {
      setToast("Reabre la sesión para seguir registrando");
      return;
    }
    if (quick.enabled) {
      quick.apply([student]);
      return;
    }
    const existing = metrics?.latest.get(student.id);
    setNote(existing?.note ?? "");
    setError("");
    setSelectedStudent(student);
  }

  async function closeSession() {
    if (!activeSession) return;
    if (quick.failed.some((task) => task.sessionId === activeSession.id)) {
      setError("Quedan registros sin guardar. Reinténtalos o descártalos antes de finalizar.");
      return;
    }
    const result = await execute({
      type: "setSessionStatus",
      sessionId: activeSession.id,
      status: "closed",
    });
    if (!result) return;
    quick.setEnabled(false);
    setView("report");
    setToast("Sesión cerrada e informe actualizado");
  }

  async function reopenSession() {
    if (!activeSession) return;
    const result = await execute({
      type: "setSessionStatus",
      sessionId: activeSession.id,
      status: "active",
    });
    if (result) setToast("Sesión reabierta");
  }

  async function updateCourseRoster(targetCourseId: string, entries: RosterEntry[]) {
    const result = await execute({ type: "updateRoster", courseId: targetCourseId, entries });
    if (!result) return false;
    const { added, updated, withdrawn } = result.plan;
    setCourseId(targetCourseId);
    if (targetCourseId !== courseId) {
      setActiveSessionId(null);
      setSelectedTemplateId(
        result.state.roomTemplates.find((template) => template.courseId === targetCourseId)?.id
          ?? DEFAULT_ROOM_TEMPLATE_ID,
      );
    }
    setToast([
      "Nómina actualizada:",
      `${added.length} ${added.length === 1 ? "nuevo" : "nuevos"},`,
      `${updated.length} con cambios,`,
      `${withdrawn.length} ${withdrawn.length === 1 ? "deja" : "dejan"} el curso`,
    ].join(" "));
    return true;
  }

  async function importCourse(courseName: string, entries: RosterEntry[], options?: NewCourseOptions) {
    const result = await execute({
      type: "importStudents",
      courseName,
      academicYear: options?.academicYear ?? new Date().getFullYear(),
      entries,
      focusNumbers: options?.focusNumbers ?? [],
      spaceId: options?.spaceId,
    });
    if (!result) return false;
    setCourseId(result.courseId);
    setSelectedTemplateId(result.roomTemplateId);
    setActiveSessionId(null);
    // La sala elegida reemplaza a la habitual con que nace el curso.
    if (options?.room) {
      const shaped = await execute({
        type: "updateRoomLayout",
        roomTemplateId: result.roomTemplateId,
        name: options.room.name,
        layout: options.room.layout,
      });
      if (!shaped) {
        setToast("Curso creado con la sala habitual: no se pudo guardar la sala elegida");
        return true;
      }
    }
    setToast(`Curso creado con ${Math.min(entries.length, 80)} estudiantes`);
    return true;
  }

  async function updateFocusStudents(targetCourseId: string, studentIds: string[]) {
    const result = await execute({ type: "setFocusStudents", courseId: targetCourseId, studentIds });
    if (!result) return false;
    setToast("Estudiantes foco actualizados");
    return true;
  }

  async function archiveCourse(targetCourseId: string, archived: boolean) {
    const result = await execute({ type: "setCourseArchived", courseId: targetCourseId, archived });
    if (!result) return false;
    if (archived && targetCourseId === courseId) {
      const next = result.state.courses.find((item) => !item.archivedAt && item.id !== targetCourseId);
      if (next) chooseCourse(next.id);
    }
    setToast(archived ? "Curso archivado" : "Curso restaurado");
    return true;
  }

  async function updateCourseDetails(targetCourseId: string, name: string, academicYear: number) {
    const result = await execute({ type: "updateCourseDetails", courseId: targetCourseId, name, academicYear });
    if (!result) return false;
    setToast("Curso actualizado");
    return true;
  }

  async function createRoom(draft: RoomDraft) {
    if (!course) return false;
    const result = await execute({ type: "createRoomTemplate", courseId: course.id, name: draft.name, layout: draft.layout });
    if (!result) return false;
    if (!activeSession) setSelectedTemplateId(result.roomTemplateId);
    setMovingStudent(null);
    setToast(`Sala «${draft.name}» creada`);
    return true;
  }

  async function updateRoom(draft: RoomDraft) {
    const result = await execute({
      type: "updateRoomLayout",
      roomTemplateId: activeRoomTemplateId,
      name: draft.name,
      layout: draft.layout,
    });
    if (!result) return false;
    setMovingStudent(null);
    setToast(result.released
      ? `Sala actualizada: ${result.released} ${result.released === 1 ? "estudiante quedó" : "estudiantes quedaron"} sin puesto`
      : "Sala actualizada");
    return true;
  }

  function selectRoomTemplate(roomTemplateId: string) {
    setSelectedTemplateId(roomTemplateId);
    setMovingStudent(null);
  }

  async function exportExcel() {
    if (!data || !activeSession || !metrics) return;
    try {
      await exportSessionExcel({
        data,
        session: activeSession,
        course,
        teacher: selectedTeacher,
        roomTemplate: activeRoomTemplate,
        metrics,
      });
    } catch {
      setError("No fue posible generar el archivo Excel.");
    }
  }

  async function exportPdf() {
    if (!data || !activeSession || !metrics) return;
    try {
      await exportSessionPdf({
        data,
        session: activeSession,
        course,
        teacher: selectedTeacher,
        roomTemplate: activeRoomTemplate,
        metrics,
      });
    } catch {
      setError("No fue posible generar el archivo PDF.");
    }
  }

  function openHistorySession(id: number) {
    if (!data) return;
    const session = data.sessions.find((item) => item.id === id);
    if (session) setSelectedTemplateId(sessionRoomTemplateId(session));
    setActiveSessionId(id);
    setView("report");
  }

  function downloadBackup() {
    if (!data) return;
    downloadText(backupFileName(), JSON.stringify(createBackup(data), null, 2));
  }

  function downloadRawData(raw: string, prefix: string) {
    downloadText(backupFileName(prefix), raw);
  }

  // Tras reemplazar los datos, la plantilla elegida también debe existir.
  function resetSessionView(state: MonitoringState) {
    const nextCourseId = resolveCourseId(state, courseChoice);
    setSelectedTemplateId(
      state.roomTemplates.find((template) => template.courseId === nextCourseId)?.id
        ?? DEFAULT_ROOM_TEMPLATE_ID,
    );
    setActiveSessionId(null);
    setSelectedStudent(null);
    setNote("");
    setReorganizing(false);
    setMovingStudent(null);
    setSearch("");
    setView("monitor");
  }

  async function restoreBackup(state: MonitoringState) {
    const result = await restore(state);
    if (!result) return false;
    // Los ids numéricos de clase pueden repetirse entre respaldos distintos.
    resetSessionView(state);
    setToast(result.copyKept
      ? "Respaldo restaurado"
      : "Respaldo restaurado, sin espacio para guardar una copia de los datos anteriores");
    return true;
  }

  async function startFresh() {
    const state = await resetToDemo();
    if (!state) return;
    resetSessionView(state);
    setToast("Se cargaron los datos de demostración");
  }

  function closeStudentSheet() {
    setSelectedStudent(null);
    setNote("");
  }

  async function assignSeats() {
    const result = await execute({ type: "assignSeatsByNumber", roomTemplateId: activeRoomTemplateId });
    if (!result) return;
    setMovingStudent(null);
    setToast(result.assigned
      ? `${result.assigned} ${result.assigned === 1 ? "estudiante ubicado" : "estudiantes ubicados"} por N°`
      : "No quedan estudiantes sin puesto o no hay puestos libres");
  }

  async function updateProfileName(fullName: string) {
    if (!(repository instanceof SupabaseMonitoringRepository)) return false;
    const done = await run(() => repository.updateProfileName(fullName), "No fue posible guardar tu nombre.");
    if (done !== null) setToast("Nombre actualizado");
    return done !== null;
  }

  function toggleReorganizing(value: boolean) {
    if (value) quick.setEnabled(false);
    setReorganizing(value);
    setMovingStudent(null);
  }

  return {
    data,
    account,
    blocked,
    error,
    notice,
    setNotice,
    busy,
    persistence,
    localBackup,
    reload,
    setError,
    view,
    setView,
    courseId,
    selectedTeacherId,
    selectedTemplateId,
    activeSession,
    selectedTeacher,
    activeRoomTemplateId,
    activeRoomTemplate,
    activeRoomSlots,
    activeSeatAssignments,
    course,
    courseRoomTemplates,
    courseStudents,
    visibleStudents,
    readyCourseIds,
    courseReady,
    metrics,
    filteredStudents,
    activeLatest,
    round,
    setRound,
    layoutMode,
    setLayoutMode,
    search,
    setSearch,
    selectedStudent,
    note,
    setNote,
    showSessionForm,
    setShowSessionForm,
    showImport,
    setShowImport,
    reorganizing,
    movingStudent,
    toast,
    quick,
    chooseTeacher,
    chooseCourse,
    openSessionForm,
    createNewSession,
    record,
    setStudentPresence,
    moveTo,
    selectSeat,
    closeSession,
    reopenSession,
    importCourse,
    updateCourseRoster,
    updateFocusStudents,
    archiveCourse,
    updateCourseDetails,
    exportExcel,
    exportPdf,
    openHistorySession,
    closeStudentSheet,
    toggleReorganizing,
    downloadBackup,
    downloadRawData,
    restoreBackup,
    startFresh,
    listSavedCopies,
    deleteSavedCopy,
    assignSeats,
    createRoom,
    updateRoom,
    selectRoomTemplate,
    updateProfileName,
  };
}
