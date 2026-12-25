import { ArrowRight, Star } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import type { PendingStatus } from "@/features/monitoring/hooks/use-quick-record";
import { PendingLabel } from "./pending-label";
import type { Observation, Student } from "@/types/monitoring";

type StudentListProps = {
  students: Student[];
  latest: Map<string, Observation>;
  presenceMap: Map<string, boolean>;
  pending: Map<string, PendingStatus>;
  onSelect: (student: Student) => void;
  movingStudent: Student | null;
};

export function StudentList({
  students,
  latest,
  presenceMap,
  pending,
  onSelect,
  movingStudent,
}: StudentListProps) {
  return (
    <div className="student-list card">
      {students.map((student) => {
        const observation = latest.get(student.id);
        const absent = presenceMap.get(student.id) === false;
        return (
          <button
            key={student.id}
            className={movingStudent?.id === student.id ? "selected" : ""}
            onClick={() => onSelect(student)}
          >
            <span className="list-number">{student.number ?? "—"}</span>
            <span className="list-name">
              <strong>{student.displayName}{student.isFocus ? <Star className="focus-star" size={14} fill="currentColor" aria-label="Estudiante foco" /> : null}</strong>
              <small>{pending.has(student.id) ? <PendingLabel status={pending.get(student.id)!} /> : student.fullName}</small>
            </span>
            <StatusBadge observation={observation} absent={absent} />
            <ArrowRight size={17} />
          </button>
        );
      })}
    </div>
  );
}
