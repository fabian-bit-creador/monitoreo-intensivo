import { AlertTriangle, LoaderCircle } from "lucide-react";
import type { PendingStatus } from "@/features/monitoring/hooks/use-quick-record";

/** Estado de guardado de un registro rápido, junto al estudiante. */
export function PendingLabel({ status }: { status: PendingStatus }) {
  return status === "saving"
    ? <span className="pending-label"><LoaderCircle className="spin" size={11} /> Guardando…</span>
    : <span className="pending-label failed"><AlertTriangle size={11} /> Sin guardar</span>;
}
