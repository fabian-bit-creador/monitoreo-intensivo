import { APP_NAME } from "@/config/app";
import { cellLabel } from "@/features/reports/components/student-cell";
import type { ClassResult, CourseSummary, Learning, StudentResult } from "./course-analytics";
import type {
  ClassSession,
  Course,
  MonitoringState,
  RoomTemplate,
  SessionMetrics,
  Teacher,
} from "@/types/monitoring";

type ExportContext = {
  data: MonitoringState;
  session: ClassSession;
  course: Course | null;
  teacher: Teacher | null;
  roomTemplate: RoomTemplate | null;
  metrics: SessionMetrics;
};

export async function exportSessionExcel(context: ExportContext) {
  const { data, session, course, teacher, roomTemplate, metrics } = context;
  const XLSX = await import("xlsx");
  const workbook = XLSX.utils.book_new();
  const summary = [
    ["MONITOREO PI · INFORME DE SESIÓN"],
    ["Docente", teacher?.fullName ?? ""],
    ["Curso", course?.name ?? ""],
    ["Plantilla", roomTemplate?.name ?? ""],
    ["Fecha", session.date],
    ["Módulo", session.module],
    ["Objetivo", session.objective],
    ["Cobertura", `${metrics.coverage}%`],
    ["I", metrics.counts.I],
    ["R", metrics.counts.R],
    ["C", metrics.counts.C],
    ["Sin registro", metrics.unobserved],
    ["Ausentes", metrics.absent],
  ];
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.aoa_to_sheet(summary),
    "Resumen",
  );

  const detail = metrics.roster.map((student) => {
    const observation = metrics.latest.get(student.id);
    const present = metrics.presenceMap.get(student.id) !== false;
    return {
      "N°": student.number,
      Estudiante: student.fullName,
      Presente: present ? "Sí" : "No",
      Estado: present ? observation?.code ?? "Sin registro" : "Ausente",
      "Avance %": observation?.progress ?? "",
      Recorrido: observation?.round ?? "",
      Observación: observation?.note ?? "",
    };
  });
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet(detail),
    "Detalle",
  );
  XLSX.writeFile(workbook, `monitoreo-pi-${session.date}.xlsx`);

  void data;
}

export async function exportSessionPdf(context: ExportContext) {
  const { session, course, teacher, roomTemplate, metrics } = context;
  const [{ jsPDF }, autoTableModule] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  const document = new jsPDF();
  const autoTable = autoTableModule.default;
  document.setTextColor(23, 55, 94);
  document.setFontSize(18);
  document.text(`${APP_NAME} · Informe de sesión`, 14, 18);
  document.setTextColor(60, 70, 85);
  document.setFontSize(10);
  document.text(`${teacher?.fullName ?? "Docente"} · ${course?.name ?? "Curso"}`, 14, 26);
  document.text(`${roomTemplate?.name ?? "Sala"} · ${session.date}`, 14, 31);
  document.text(
    `${session.module} · Cobertura ${metrics.coverage}% · I ${metrics.counts.I} · R ${metrics.counts.R} · C ${metrics.counts.C}`,
    14,
    36,
  );
  autoTable(document, {
    startY: 43,
    head: [["Estudiante", "Estado", "Avance", "Recorrido", "Observación"]],
    body: metrics.roster.map((student) => {
      const observation = metrics.latest.get(student.id);
      const present = metrics.presenceMap.get(student.id) !== false;
      return [
        student.displayName,
        present ? observation?.code ?? "Sin registro" : "Ausente",
        observation?.code === "R" ? `${observation.progress ?? 0}%` : "—",
        observation?.round ?? "—",
        observation?.note ?? "",
      ];
    }),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [23, 55, 94] },
  });
  document.save(`monitoreo-pi-${session.date}.pdf`);
}

type CourseExport = {
  course: Course;
  classes: ClassResult[];
  summary: CourseSummary;
  learnings: Learning[];
  students: StudentResult[];
};

const orEmpty = (value: number | null) => value ?? "";

/** Informe del curso: resumen, clases, aprendizajes y trayectoria. */
export async function exportCourseExcel({ course, classes, summary, learnings, students }: CourseExport) {
  const XLSX = await import("xlsx");
  const workbook = XLSX.utils.book_new();
  const first = classes[0].session.date;
  const last = classes[classes.length - 1].session.date;
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    [`${APP_NAME.toLocaleUpperCase("es")} · INFORME DEL CURSO`],
    ["Curso", course.name],
    ["Período", `${first} a ${last}`],
    ["Clases finalizadas", summary.classes],
    [],
    ["Indicador", "%", "Casos", "Total", "Cálculo"],
    ["Cobertura", orEmpty(summary.coverage), summary.observed, summary.present, "Observados ÷ presentes"],
    ["Logro comprobado", orEmpty(summary.achievement), summary.counts.C, summary.observed, "C ÷ observados"],
    ["Requieren inicio", orEmpty(summary.needsStart), summary.counts.I, summary.observed, "I ÷ observados"],
    ["Progresión", orEmpty(summary.progression), summary.progressed, summary.startedInI, "Pasaron de I a R o C ÷ quienes estuvieron en I"],
    ["Asistencia", orEmpty(summary.attendance), summary.present, summary.enrolled, "Presentes ÷ nómina"],
  ]), "Resumen");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(classes.map(({ session, metrics }) => ({
    Fecha: session.date,
    Módulo: session.module,
    Objetivo: session.objective,
    "Criterio de éxito": session.successCriteria,
    Presentes: metrics.present.length,
    Ausentes: metrics.absent,
    Observados: metrics.observed,
    I: metrics.counts.I,
    R: metrics.counts.R,
    C: metrics.counts.C,
    "Cobertura %": metrics.coverage,
  }))), "Clases");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(learnings.map((item) => ({
    Módulo: item.module,
    "Criterio de éxito": item.criterion,
    Clases: item.summary.classes,
    Presentes: item.summary.present,
    Observados: item.summary.observed,
    I: item.summary.counts.I,
    R: item.summary.counts.R,
    C: item.summary.counts.C,
    "Logro %": orEmpty(item.summary.achievement),
    "Última vez": item.lastDate,
  }))), "Aprendizajes");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ["N°", "Estudiante", "Asistió", "Observado", "En C", "Requiere apoyo", ...classes.map(({ session }) => `${session.date} ${session.module}`)],
    ...students.map((row) => [
      row.student.number ?? "", row.student.fullName, row.attended, row.observed, row.achieved,
      classes.length >= 2 ? row.support ?? "" : "", ...row.cells.map(cellLabel),
    ]),
  ]), "Estudiantes");
  XLSX.writeFile(workbook, `informe-curso-${last}.xlsx`);
}
