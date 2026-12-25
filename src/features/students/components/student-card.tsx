import { StatusBadge } from "@/components/ui/status-badge";
import { Star } from "lucide-react";
import type { PendingStatus } from "@/features/monitoring/hooks/use-quick-record";
import { PendingLabel } from "./pending-label";
import type { Observation, Student } from "@/types/monitoring";

type StudentCardProps = {
  student: Student;
  observation?: Observation;
  absent: boolean;
  /** Registro rápido en camino o sin guardar. */
  pending?: PendingStatus;
  selected: boolean;
  onClick: () => void;
  compact?: boolean;
};

export function StudentCard({
  student,
  observation,
  absent,
  pending,
  selected,
  onClick,
  compact = false,
}: StudentCardProps) {
  const state = absent ? "absent" : observation?.code.toLowerCase() ?? "empty";
  return (
    <button
      className={`student-card state-${state} ${selected ? "selected" : ""} ${compact ? "compact" : ""}`}
      onClick={onClick}
    >
      <span className="student-number">{student.number ?? "—"}</span>
      <strong>{student.displayName}{student.isFocus ? <Star className="focus-star" size={15} fill="currentColor" aria-label="Estudiante foco" /> : null}</strong>
      <StatusBadge observation={observation} absent={absent} />
      <small>
        {pending
          ? <PendingLabel status={pending} />
          : observation ? `Recorrido ${observation.round}` : "Toca para registrar"}
      </small>
    </button>
  );
}
