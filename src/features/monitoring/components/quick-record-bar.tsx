import { useState } from "react";
import { CheckCheck, LoaderCircle, Undo2 } from "lucide-react";
import type { QuickRecord } from "@/features/monitoring/hooks/use-quick-record";
import { markLabel, QUICK_MARKS } from "@/features/monitoring/lib/quick-record";
import type { Student } from "@/types/monitoring";

type QuickRecordBarProps = {
  quick: QuickRecord;
  round: number;
  /** Presentes observados en este recorrido. */
  observed: number;
  present: number;
  /** Presentes sin registro en la clase. */
  remaining: Student[];
};

export function QuickRecordBar({ quick, round, observed, present, remaining }: QuickRecordBarProps) {
  const [confirming, setConfirming] = useState(false);
  const { option, savingCount, undoable, undoing } = quick;
  const label = markLabel(option.mark);
  const canMarkRest = option.mark.kind === "code" && remaining.length > 0;

  return (
    <section className="quick-bar card" aria-label="Registro rápido">
      <div className="quick-palette" role="group" aria-label="Estado que se registra al tocar">
        {QUICK_MARKS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`quick-mark mark-${item.mark.kind === "code" ? item.mark.code.toLowerCase() : "absent"} ${item.id === option.id ? "active" : ""}`}
            aria-pressed={item.id === option.id}
            aria-label={item.name}
            onClick={() => {
              quick.setMarkId(item.id);
              setConfirming(false);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="quick-status">
        <p role="status">
          <strong>Toca a cada estudiante para marcar {label}.</strong>{" "}
          <span>Recorrido {round}: {observed} de {present}.</span>
          {savingCount ? <span className="quick-saving"><LoaderCircle className="spin" size={13} /> Guardando {savingCount}</span> : null}
        </p>
        <div className="quick-actions">
          {confirming && canMarkRest ? (
            <>
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  setConfirming(false);
                  quick.apply(remaining);
                }}
              >
                <CheckCheck size={16} /> Sí, marcar {remaining.length} como {label}
              </button>
              <button type="button" className="ghost-button" onClick={() => setConfirming(false)}>Cancelar</button>
            </>
          ) : (
            <>
              {canMarkRest ? (
                <button type="button" className="secondary-button" onClick={() => setConfirming(true)}>
                  <CheckCheck size={16} /> Marcar a los que faltan ({remaining.length})
                </button>
              ) : null}
              {undoable ? (
                <button
                  type="button"
                  className="secondary-button"
                  disabled={undoing}
                  onClick={() => void quick.undo()}
                  title={undoable.label}
                >
                  <Undo2 size={16} /> Deshacer
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
