import type { StudentCell } from "@/features/reports/lib/course-analytics";

export function cellLabel(cell: StudentCell) {
  if (cell.state === "out") return "No estaba en la nómina";
  if (cell.state === "absent") return "Ausente";
  if (cell.state === "empty") return "Presente sin registro";
  if (cell.state === "R") return `En revisión, ${cell.progress ?? 0} %`;
  return cell.state === "I" ? "Requiere instrucciones" : "Correcto";
}

/** Estado final de un estudiante en una clase: siempre con letra, no solo color. */
export function StudentCellMark({ cell }: { cell: StudentCell }) {
  if (cell.state === "out") return <span className="sr-only">{cellLabel(cell)}</span>;
  const text = cell.state === "empty" ? "·" : cell.state === "absent" ? "A" : cell.state;
  return (
    <span className={`journey-cell cell-${cell.state.toLowerCase()}`} role="img" aria-label={cellLabel(cell)} title={cellLabel(cell)}>
      {text}{cell.state === "R" ? <small>{cell.progress ?? 0}</small> : null}
    </span>
  );
}
