"use client";

import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Legend,
} from "recharts";
import { useLocale } from "@/components/providers/LocaleProvider";

const TOOLTIP_STYLE = {
  backgroundColor: "var(--vibe-surface, #ffffff)",
  borderColor: "var(--vibe-border, #e2e8f0)",
  color: "var(--vibe-ink, #0f172a)",
  borderRadius: "10px",
  fontSize: "12px",
  boxShadow: "0 8px 24px rgba(15, 23, 42, 0.12)",
};

export function BandTrajectoryChart({
  data,
  emptyText,
  labels,
}: {
  data: Array<{
    label: string;
    overall?: number | null;
    listening?: number | null;
    reading?: number | null;
    writing?: number | null;
    speaking?: number | null;
  }>;
  emptyText?: string;
  labels?: {
    overall: string;
    listening: string;
    reading: string;
    writing: string;
    speaking: string;
  };
}) {
  const { t } = useLocale();
  if (data.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-vibe-border px-4 text-center text-sm text-vibe-dim">
        {emptyText ?? t.reports.bandTrajectoryEmpty}
      </div>
    );
  }
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, left: -16, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} />
          <YAxis domain={[3, 9]} ticks={[3, 4, 5, 6, 7, 8, 9]} tick={{ fontSize: 11, fill: "#64748b" }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: "11px" }} />
          <Line type="monotone" dataKey="overall" name={labels?.overall ?? t.reports.overallLabel} stroke="#1D4E89" strokeWidth={3} dot={{ r: 4 }} />
          <Line type="monotone" dataKey="listening" name={labels?.listening ?? t.ielts.skillListening} stroke="#0E7490" strokeWidth={1.8} strokeDasharray="4 4" />
          <Line type="monotone" dataKey="reading" name={labels?.reading ?? t.ielts.skillReading} stroke="#059669" strokeWidth={1.8} strokeDasharray="4 4" />
          <Line type="monotone" dataKey="writing" name={labels?.writing ?? t.ielts.skillWriting} stroke="#7C3AED" strokeWidth={1.8} strokeDasharray="4 4" />
          <Line type="monotone" dataKey="speaking" name={labels?.speaking ?? t.ielts.skillSpeaking} stroke="#D97706" strokeWidth={1.8} strokeDasharray="4 4" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SkillBarChart({
  data,
}: {
  data: Array<{ skill: string; band: number }>;
}) {
  const { t } = useLocale();
  if (data.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-vibe-border text-sm text-vibe-dim">
        {t.reports.noSkillDataYet}
      </div>
    );
  }
  return (
    <div className="h-60 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 16, left: -16, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" />
          <XAxis dataKey="skill" tick={{ fontSize: 12, fill: "#64748b" }} />
          <YAxis domain={[0, 9]} ticks={[0, 3, 6, 9]} tick={{ fontSize: 11, fill: "#64748b" }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Bar dataKey="band" name={t.reports.averageBandLabel} fill="#1D4E89" radius={[6, 6, 0, 0]} maxBarSize={48} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SkillRadarChart({
  data,
}: {
  data: Array<{ skill: string; band: number }>;
}) {
  const { t } = useLocale();
  if (data.length === 0 || data.every((d) => !d.band)) {
    return (
      <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-vibe-border px-4 text-center text-sm text-vibe-dim">
        {t.reports.noSkillDataYet}
      </div>
    );
  }
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} outerRadius="58%" margin={{ top: 16, right: 28, bottom: 16, left: 28 }}>
          <PolarGrid stroke="rgba(148,163,184,0.35)" />
          <PolarAngleAxis dataKey="skill" tick={{ fontSize: 11, fill: "#64748b" }} />
          <PolarRadiusAxis
            angle={45}
            domain={[0, 9]}
            ticks={[3, 6, 9]}
            tick={{ fontSize: 10, fill: "#94a3b8" }}
            axisLine={false}
          />
          <Radar
            name={t.reports.bandPrefix}
            dataKey="band"
            stroke="#0E7490"
            fill="#0E7490"
            fillOpacity={0.28}
            strokeWidth={2}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CriterionBarChart({
  data,
}: {
  data: Array<{ criterion: string; task1?: number | null; task2?: number | null; speaking?: number | null }>;
}) {
  const { t } = useLocale();
  if (data.length === 0) return null;
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 16, left: -16, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" />
          <XAxis dataKey="criterion" tick={{ fontSize: 11, fill: "#64748b" }} />
          <YAxis domain={[0, 9]} ticks={[0, 3, 6, 9]} tick={{ fontSize: 11, fill: "#64748b" }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: "11px" }} />
          <Bar dataKey="task1" name={t.reports.writingT1Short} fill="#0E7490" radius={[4, 4, 0, 0]} maxBarSize={24} />
          <Bar dataKey="task2" name={t.reports.writingT2Short} fill="#1D4E89" radius={[4, 4, 0, 0]} maxBarSize={24} />
          <Bar dataKey="speaking" name={t.ielts.skillSpeaking} fill="#7C3AED" radius={[4, 4, 0, 0]} maxBarSize={24} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
