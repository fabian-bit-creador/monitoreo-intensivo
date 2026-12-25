"use client";

import { useMemo, useState } from "react";
import { Check, FileSpreadsheet, HeartHandshake, History, ListChecks, Target, UsersRound } from "lucide-react";
import { shortDate, todayIso } from "@/lib/date";
import {
  closedClasses,
  learningResults,
  PERIODS,
  pointsDifference,
  selectPeriod,
  studentResults,
  summarize,
  type PeriodId,
  type StudentResult,
} from "@/features/reports/lib/course-analytics";
import { exportCourseExcel } from "@/features/reports/lib/export-report";
import type { Course, MonitoringState } from "@/types/monitoring";
import { CourseTrend } from "./course-trend";
import { StudentCellMark } from "./student-cell";
import { StudentDetailModal } from "./student-detail-modal";

type CourseReportProps = {
  data: MonitoringState;
  course: Course;
  teacherId: string;
  onOpenSession: (id: number) => void;
  onError: (message: string) => void;
};

type StudentFilter = "all" | "support" | "focus";

/** La clase más reciente queda a la vista aunque la tabla no quepa. */
function showLatest(element: HTMLDivElement | null) {
  if (element) element.scrollLeft = element.scrollWidth;
}

const show = (value: number | null) => (value === null ? "—" : `${value}%`);

function Change({ current, previous }: { current: number | null; previous: number | null }) {
  const points = pointsDifference(current, previous);
  if (points === null) return null;
  if (points === 0) return <em>igual que antes</em>;
  return <em>{points > 0 ? "▲" : "▼"} {Math.abs(points)} {Math.abs(points) === 1 ? "punto" : "puntos"}</em>;
}

export function CourseReport({ data, course, teacherId, onOpenSession, onError }: CourseReportProps) {
  const [period, setPeriod] = useState<PeriodId>("last10");
  const [filter, setFilter] = useState<StudentFilter>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const all = useMemo(() => closedClasses(data, course.id, teacherId), [course.id, data, teacherId]);
  const report = useMemo(() => {
    const { current, previous } = selectPeriod(all, period, todayIso());
    return {
      classes: current,
      summary: summarize(current),
      previous: summarize(previous),
      learnings: learningResults(current),
      students: studentResults(current, data.students, course.id),
    };
  }, [all, course.id, data.students, period]);
  const { classes, summary, previous, learnings, students } = report;
  const support = students.filter((row) => row.support);
  const hasFocus = students.some((row) => row.student.isFocus);
  const visible = students.filter((row) => (
    filter === "support" ? row.support : filter === "focus" ? row.student.isFocus : true
  ));
  const detail = students.find((row) => row.student.id === selected) ?? null;
  const enough = classes.length >= 2;

  return (
    <>
      <div className="report-heading">
        <div>
          <p className="eyebrow">Informe del curso</p>
          <h1>{course.name}</h1>
          <p>
            {classes.length
              ? `${classes.length} ${classes.length === 1 ? "clase finalizada" : "clases finalizadas"}, del ${shortDate(classes[0].session.date)} al ${shortDate(classes[classes.length - 1].session.date)}.`
              : "Aquí se resume cómo avanza el curso entre una clase y otra."}
          </p>
        </div>
        <div className="report-actions">
          <select aria-label="Período" value={period} onChange={(event) => setPeriod(event.target.value as PeriodId)}>
            {PERIODS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
          <button
            className="secondary-button"
            disabled={!classes.length}
            onClick={() => void exportCourseExcel({ course, ...report }).catch(
              () => onError("No fue posible crear el Excel. Inténtalo nuevamente."),
            )}
          >
            <FileSpreadsheet size={17} /> Excel
          </button>
        </div>
      </div>

      {!classes.length ? (
        <div className="card chart-empty course-empty">
          <History size={28} />
          <p>
            {all.length
              ? "No hay clases finalizadas en este período. Elige uno más largo."
              : "Los indicadores aparecen al finalizar la primera clase del curso."}
          </p>
        </div>
      ) : (
        <>
          <section className="report-kpis" aria-label="Indicadores del período">
            <article><span>Cobertura</span><strong>{show(summary.coverage)}</strong><small>{summary.observed} de {summary.present} presentes observados <Change current={summary.coverage} previous={previous.coverage} /></small></article>
            <article><span>Logro comprobado</span><strong>{show(summary.achievement)}</strong><small>{summary.counts.C} C de {summary.observed} observados <Change current={summary.achievement} previous={previous.achievement} /></small></article>
            <article><span>Requieren inicio</span><strong>{show(summary.needsStart)}</strong><small>{summary.counts.I} terminaron en I <Change current={summary.needsStart} previous={previous.needsStart} /></small></article>
            <article><span>Progresión</span><strong>{show(summary.progression)}</strong><small>{summary.progressed} de {summary.startedInI} salieron de I <Change current={summary.progression} previous={previous.progression} /></small></article>
            <article><span>Asistencia</span><strong>{show(summary.attendance)}</strong><small>{summary.present} de {summary.enrolled} <Change current={summary.attendance} previous={previous.attendance} /></small></article>
          </section>
          <p className="table-note course-note">
            Sumas de todas las clases del período.{" "}
            {previous.classes
              ? `▲▼ compara con ${previous.classes === 1 ? "la clase anterior" : `las ${previous.classes} clases anteriores`} al período. `
              : ""}
            A quien no se observó no se le cuenta como «no logrado».
          </p>

          <section className="analytics-grid">
            <article className="card analytics-card">
              <div className="card-heading">
                <div><p className="eyebrow">Evolución</p><h2>Cobertura y logro por clase</h2></div>
                <History size={19} />
              </div>
              {enough
                ? <CourseTrend classes={classes} />
                : <div className="chart-empty"><History size={28} /><p>La evolución aparece desde la segunda clase finalizada.</p></div>}
            </article>

            <article className="card analytics-card">
              <div className="card-heading">
                <div><p className="eyebrow">Mirar primero</p><h2>Requieren apoyo{enough ? `: ${support.length} de ${students.length}` : ""}</h2></div>
                <HeartHandshake size={19} />
              </div>
              {!enough ? (
                <div className="chart-empty"><p>Con una sola clase no se sacan conclusiones. Finaliza al menos dos.</p></div>
              ) : support.length ? (
                <ul className="support-list">
                  {support.map((row) => (
                    <li key={row.student.id}>
                      <button type="button" onClick={() => setSelected(row.student.id)}>
                        <strong>{row.student.displayName}</strong>
                        <span>{row.support}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="all-clear"><Check size={22} /><p>Nadie cumple las reglas de apoyo en este período.</p></div>
              )}
              <details className="roster-list">
                <summary>Cómo se elige</summary>
                <p className="metric-definition">
                  Terminó en I en sus dos últimas clases observadas; no llegó a C en las tres últimas; estuvo
                  presente sin registro en sus dos o más últimas clases; o faltó a la mitad o más de las clases, con
                  tres o más. No es una calificación.
                </p>
              </details>
            </article>
          </section>

          <section className="card priority-table">
            <div className="card-heading">
              <div><p className="eyebrow">Aprendizajes</p><h2>Logro por criterio de éxito</h2></div>
              <Target size={19} />
            </div>
            <div className="table-scroll" role="region" aria-label="Logro por criterio de éxito" tabIndex={0}>
              <table className="learning-table">
                <thead><tr><th>Criterio de éxito</th><th>Clases</th><th>Observados</th><th>Estado final</th><th>Logro</th></tr></thead>
                <tbody>
                  {learnings.map(({ key, criterion, module, lastDate, summary: result }) => (
                    <tr key={key}>
                      <td><strong>{criterion}</strong><small>{module} · última vez {shortDate(lastDate)}</small></td>
                      <td>{result.classes}</td>
                      <td>{result.observed} de {result.present}</td>
                      <td>
                        {result.observed ? (
                          <div className="learning-bar">
                            <span className="status-stack" aria-hidden="true">
                              {(["I", "R", "C"] as const).map((code) => (result.counts[code] ? (
                                <span key={code} className={`stack-${code.toLowerCase()}`} style={{ width: `${(result.counts[code] / result.observed) * 100}%` }} />
                              ) : null))}
                            </span>
                            <small>I {result.counts.I} · R {result.counts.R} · C {result.counts.C}</small>
                          </div>
                        ) : "Sin registros"}
                      </td>
                      <td><strong>{show(result.achievement)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="table-note">Parte por el menor logro. Las clases se agrupan cuando repiten módulo y criterio de éxito.</p>
          </section>

          <section className="card priority-table">
            <div className="card-heading">
              <div><p className="eyebrow">Trayectoria</p><h2>Cada estudiante, clase a clase</h2></div>
              <UsersRound size={19} />
            </div>
            <div className="journey-tools">
              <select aria-label="Estudiantes que se muestran" value={filter} onChange={(event) => setFilter(event.target.value as StudentFilter)}>
                <option value="all">Todo el curso ({students.length})</option>
                {enough ? <option value="support">Requieren apoyo ({support.length})</option> : null}
                {hasFocus ? <option value="focus">Estudiantes foco ({students.filter((row) => row.student.isFocus).length})</option> : null}
              </select>
              <p>I instrucciones · R revisión con su avance · C correcto · «·» presente sin registro · A ausente</p>
            </div>
            <div className="table-scroll" role="region" aria-label="Trayectoria por estudiante" tabIndex={0} ref={showLatest}>
              <table className="journey-table">
                <thead>
                  <tr>
                    <th>Estudiante</th>
                    {classes.map(({ session }) => (
                      <th key={session.id}>
                        <button type="button" onClick={() => onOpenSession(session.id)} title={`Abrir informe: ${session.module}`}>
                          {shortDate(session.date)}
                        </button>
                      </th>
                    ))}
                    <th>C</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row: StudentResult) => (
                    <tr key={row.student.id}>
                      <th scope="row">
                        <button type="button" onClick={() => setSelected(row.student.id)}>{row.student.displayName}</button>
                      </th>
                      {row.cells.map((cell) => <td key={cell.sessionId}><StudentCellMark cell={cell} /></td>)}
                      <td><strong>{row.achieved}</strong> de {row.observed}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!visible.length ? <p className="table-note">No hay estudiantes con este filtro.</p> : null}
          </section>

          <section className="card priority-table">
            <div className="card-heading">
              <div><p className="eyebrow">Detalle</p><h2>Clases del período</h2></div>
              <ListChecks size={19} />
            </div>
            <div className="table-scroll" role="region" aria-label="Clases del período" tabIndex={0}>
              <table>
                <thead><tr><th>Clase</th><th>Cobertura</th><th>I</th><th>R</th><th>C</th><th>Ausentes</th></tr></thead>
                <tbody>
                  {[...classes].reverse().map(({ session, metrics }) => (
                    <tr key={session.id}>
                      <td>
                        <button type="button" className="link-button" onClick={() => onOpenSession(session.id)}>
                          {shortDate(session.date)} · {session.module}
                        </button>
                      </td>
                      <td>{metrics.coverage}%</td>
                      <td>{metrics.counts.I}</td>
                      <td>{metrics.counts.R}</td>
                      <td>{metrics.counts.C}</td>
                      <td>{metrics.absent}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {detail ? <StudentDetailModal result={detail} classes={classes} onClose={() => setSelected(null)} /> : null}
    </>
  );
}
