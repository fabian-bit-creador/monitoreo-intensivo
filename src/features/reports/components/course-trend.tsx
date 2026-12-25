import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { shortDate } from "@/lib/date";
import { percent, type ClassResult } from "@/features/reports/lib/course-analytics";

type TrendPoint = { id: number; date: string; module: string; coverage: number | null; achievement: number | null };

/** La misma lectura está en la tabla «Clases del período». */
export function CourseTrend({ classes }: { classes: ClassResult[] }) {
  const points: TrendPoint[] = classes.map(({ session, metrics }) => ({
    id: session.id,
    date: shortDate(session.date),
    module: session.module,
    coverage: percent(metrics.observed, metrics.present.length),
    achievement: percent(metrics.counts.C, metrics.observed),
  }));
  return (
    <>
      <div className="chart-legend">
        <span><i className="legend-coverage" /> Cobertura</span>
        <span><i className="legend-achievement" /> Logro comprobado</span>
      </div>
      <div className="chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#e5eaf2" />
            <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#657187" }} tickLine={false} axisLine={{ stroke: "#dfe5ee" }} />
            <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(value) => `${value}%`} tick={{ fontSize: 11, fill: "#657187" }} tickLine={false} axisLine={false} />
            <Tooltip
              formatter={(value) => `${value}%`}
              labelFormatter={(label, payload) => {
                const point = payload[0]?.payload as TrendPoint | undefined;
                return point ? `${label} · ${point.module}` : label;
              }}
            />
            <Line type="linear" dataKey="coverage" name="Cobertura" stroke="#1e8e89" strokeWidth={2} dot={{ r: 4, strokeWidth: 0, fill: "#1e8e89" }} />
            <Line type="linear" dataKey="achievement" name="Logro comprobado" stroke="#17375e" strokeWidth={2} dot={{ r: 4, strokeWidth: 0, fill: "#17375e" }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}
