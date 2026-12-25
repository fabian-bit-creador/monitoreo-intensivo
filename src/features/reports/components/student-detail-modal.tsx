import { HeartHandshake } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { shortDate } from "@/lib/date";
import { percent, type ClassResult, type StudentResult } from "@/features/reports/lib/course-analytics";
import { cellLabel, StudentCellMark } from "./student-cell";

type StudentDetailModalProps = {
  result: StudentResult;
  classes: ClassResult[];
  onClose: () => void;
};

/** Trayectoria y observaciones escritas de un estudiante en el período. */
export function StudentDetailModal({ result, classes, onClose }: StudentDetailModalProps) {
  const { student, cells, attended, observed, achieved, support } = result;
  const achievement = percent(achieved, observed);
  const rows = cells
    .map((cell, index) => ({ cell, session: classes[index].session }))
    .filter(({ cell }) => cell.state !== "out")
    .reverse();
  return (
    <Modal title={student.displayName} onClose={onClose}>
      <div className="form-stack">
        <ul className="settings-list">
          <li>Asistió a {attended} de {result.classes} clases y tiene registro en {observed}.</li>
          <li>{observed ? `Terminó en C en ${achieved} de ${observed} (${achievement}%).` : "Todavía no tiene registros en el período."}</li>
        </ul>
        {support && classes.length >= 2 ? (
          <div className="form-help warning"><HeartHandshake size={17} /><p>{support}.</p></div>
        ) : null}
        <ol className="student-timeline">
          {rows.map(({ cell, session }) => (
            <li key={cell.sessionId}>
              <StudentCellMark cell={cell} />
              <div>
                <strong>{shortDate(session.date)} · {session.module}</strong>
                <span>{cellLabel(cell)}{session.successCriteria ? ` · ${session.successCriteria}` : ""}</span>
                {"rows" in cell && cell.rows.length > 1 ? (
                  <small>Camino en la clase: {cell.rows.map((row) => (row.code === "R" ? `R ${row.progress ?? 0}%` : row.code)).join(" → ")}</small>
                ) : null}
                {"rows" in cell ? cell.rows.filter((row) => row.note).map((row) => <q key={row.id}>{row.note}</q>) : null}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </Modal>
  );
}
