"use client";

import { useState, type ReactNode } from "react";
import { CalendarCheck, TrendingUp } from "lucide-react";
import type { Course, MonitoringState } from "@/types/monitoring";
import { CourseReport } from "./course-report";

type ReportSectionProps = {
  data: MonitoringState;
  course: Course | null;
  teacherId: string;
  onOpenSession: (id: number) => void;
  onError: (message: string) => void;
  /** Informe de la clase elegida. */
  children: ReactNode;
};

/** «Informe»: la clase elegida o la evolución del curso (ADR 0007). */
export function ReportSection({ data, course, teacherId, onOpenSession, onError, children }: ReportSectionProps) {
  const [scope, setScope] = useState<"session" | "course">("session");
  return (
    <>
      <div className="layout-tabs report-tabs" role="group" aria-label="Alcance del informe">
        <button className={scope === "session" ? "active" : ""} aria-pressed={scope === "session"} onClick={() => setScope("session")}>
          <CalendarCheck size={17} /> Esta clase
        </button>
        <button className={scope === "course" ? "active" : ""} aria-pressed={scope === "course"} onClick={() => setScope("course")}>
          <TrendingUp size={17} /> Curso
        </button>
      </div>
      {scope === "course" && course ? (
        <CourseReport
          data={data}
          course={course}
          teacherId={teacherId}
          onOpenSession={(id) => {
            onOpenSession(id);
            setScope("session");
          }}
          onError={onError}
        />
      ) : children}
    </>
  );
}
