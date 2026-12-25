import { AlertTriangle, RefreshCcw } from "lucide-react";
import type { QuickTask } from "@/features/monitoring/hooks/use-quick-record";

type UnsavedRecordsProps = {
  tasks: QuickTask[];
  onRetry: () => void;
  onDiscard: () => void;
};

/** Registros rápidos que no llegaron al servidor. */
export function UnsavedRecords({ tasks, onRetry, onDiscard }: UnsavedRecordsProps) {
  const names = tasks.slice(0, 4).map((task) => `${task.studentName} (${task.label})`).join(", ");
  const rest = tasks.length - 4;
  return (
    <div className="unsaved-records" role="alert">
      <AlertTriangle size={18} />
      <div>
        <strong>{tasks.length === 1 ? "1 registro sin guardar" : `${tasks.length} registros sin guardar`}</strong>
        <p>{names}{rest > 0 ? ` y ${rest} más` : ""}. {tasks[0].error}</p>
      </div>
      <div className="unsaved-actions">
        <button type="button" className="primary-button" onClick={onRetry}><RefreshCcw size={16} /> Reintentar</button>
        <button type="button" className="ghost-button" onClick={onDiscard}>Descartar</button>
      </div>
    </div>
  );
}
