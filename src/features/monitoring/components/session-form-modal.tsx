import { FormEvent, useState } from "react";
import { Activity, LoaderCircle, Sparkles } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { shortDate, todayIso } from "@/lib/date";
import type { ClassPlan } from "@/features/monitoring/lib/quick-record";
import type { CreateSessionInput } from "@/features/monitoring/lib/monitoring-service";
import type { Course, RoomTemplate, Teacher } from "@/types/monitoring";

type SessionFormModalProps = {
  teacher: Teacher | null;
  course: Course | null;
  courseId: string;
  teacherId: string;
  selectedTemplateId: string;
  roomTemplates: RoomTemplate[];
  /** Clases anteriores del curso, para partir de sus datos. */
  recentPlans: ClassPlan[];
  busy: boolean;
  onSubmit: (input: CreateSessionInput) => void;
  onClose: () => void;
};

export function SessionFormModal(props: SessionFormModalProps) {
  const {
    teacher,
    course,
    courseId,
    teacherId,
    selectedTemplateId,
    roomTemplates,
    recentPlans,
    busy,
    onSubmit,
    onClose,
  } = props;
  const [plan, setPlan] = useState<ClassPlan | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onSubmit({
      courseId,
      teacherId,
      roomTemplateId: String(form.get("roomTemplateId") || selectedTemplateId),
      date: String(form.get("date") || ""),
      module: String(form.get("module") || ""),
      objective: String(form.get("objective") || ""),
      successCriteria: String(form.get("successCriteria") || ""),
    });
  }

  const defaultTemplateId = roomTemplates.some((template) => template.id === selectedTemplateId)
    ? selectedTemplateId
    : roomTemplates[0]?.id;

  return (
    <Modal title="Nueva sesión de práctica independiente" onClose={onClose}>
      <form className="form-stack" onSubmit={submit}>
        <div className="form-row">
          <label><span>Docente</span><input value={teacher?.fullName ?? ""} disabled /></label>
          <label><span>Curso</span><input value={course?.name ?? ""} disabled /></label>
        </div>
        <label>
          <span>Plantilla de sala o taller</span>
          <select name="roomTemplateId" defaultValue={defaultTemplateId} required>
            {roomTemplates.map((template) => (
              <option key={template.id} value={template.id}>{template.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Fecha</span>
          <input name="date" type="date" defaultValue={todayIso()} required />
        </label>
        {recentPlans.length ? (
          <label>
            <span>Partir desde una clase anterior</span>
            <select
              value={plan?.sessionId ?? ""}
              onChange={(event) => setPlan(
                recentPlans.find((item) => String(item.sessionId) === event.target.value) ?? null,
              )}
            >
              <option value="">Escribir una clase nueva</option>
              {recentPlans.map((item) => (
                <option key={item.sessionId} value={item.sessionId}>
                  {shortDate(item.date)} · {item.module} · {item.objective}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label>
          <span>Módulo o asignatura</span>
          <input
            key={`module-${plan?.sessionId}`}
            name="module"
            defaultValue={plan?.module}
            placeholder="Ej.: Atención de clientes"
            required
          />
        </label>
        <label>
          <span>Objetivo o entregable</span>
          <textarea
            key={`objective-${plan?.sessionId}`}
            name="objective"
            defaultValue={plan?.objective}
            rows={3}
            placeholder="¿Qué deben producir o demostrar los estudiantes?"
            required
          />
        </label>
        <label>
          <span>Criterios de éxito</span>
          <textarea
            key={`criteria-${plan?.sessionId}`}
            name="successCriteria"
            defaultValue={plan?.successCriteria}
            rows={3}
            placeholder="¿Qué comprobarás antes de marcar C?"
            required
          />
        </label>
        <div className="form-help">
          <Sparkles size={17} />
          <p>Si repites el mismo criterio de éxito, el informe del curso muestra cómo avanza ese aprendizaje.</p>
        </div>
        <button className="primary-button wide" disabled={busy}>
          {busy
            ? <LoaderCircle className="spin" size={18} />
            : <Activity size={18} />}
          Iniciar recorrido 1
        </button>
      </form>
    </Modal>
  );
}
