"use client";

import { useEffect, useState } from "react";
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

export interface BandTrajectoryChartProps {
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
}

export interface SkillBarChartProps {
  data: Array<{ skill: string; band: number }>;
}

export interface SkillRadarChartProps {
  data: Array<{ skill: string; band: number }>;
}

export interface CriterionBarChartProps {
  data: Array<{
    criterion: string;
    task1?: number | null;
    task2?: number | null;
    speaking?: number | null;
  }>;
}

function useIsDarkMode(): boolean {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const check = () =>
      setDark(document.documentElement.getAttribute("data-amplify-color-mode") === "dark");
    check();
    const obs = new MutationObserver(check);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-amplify-color-mode"],
    });
    return () => obs.disconnect();
  }, []);
  return dark;
}

const TOOLTIP_STYLE = {
  backgroundColor: "var(--amplify-colors-background-secondary, #ffffff)",
  borderColor: "var(--amplify-colors-border-secondary, #e2e8f0)",
  color: "var(--amplify-colors-font-primary, #0f172a)",
  borderRadius: "10px",
  fontSize: "12px",
  boxShadow: "0 8px 24px rgba(15, 23, 42, 0.16)",
};

const TOOLTIP_LABEL_STYLE = {
  color: "var(--amplify-colors-font-primary, #0f172a)",
  fontWeight: 700,
};

export function BandTrajectoryChartInner({
  data,
  emptyText,
  labels,
}: BandTrajectoryChartProps) {
  const { t } = useLocale();
  const isDark = useIsDarkMode();
  const axisColor = isDark ? "#94a3b8" : "#64748b";
  const primarySeries = isDark ? "#60A5FA" : "#1D4E89";
  const secondarySeries = isDark ? "#22D3EE" : "#0E7490";
  if (data.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-vibe-border px-4 text-center text-sm text-vibe-dim">
        {emptyText ?? t.reports.bandTrajectoryEmpty}
      </div>
    );
  }
  return (
    <div>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 16, left: -16, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: axisColor }} />
            <YAxis domain={[3, 9]} ticks={[3, 4, 5, 6, 7, 8, 9]} tick={{ fontSize: 11, fill: axisColor }} />
            <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} />
            <Legend wrapperStyle={{ fontSize: "11px" }} />
            <Line type="monotone" dataKey="overall" name={labels?.overall ?? t.reports.overallLabel} stroke={primarySeries} strokeWidth={3} dot={{ r: 4 }} />
            <Line type="monotone" dataKey="listening" name={labels?.listening ?? t.ielts.skillListening} stroke={secondarySeries} strokeWidth={1.8} strokeDasharray="4 4" />
            <Line type="monotone" dataKey="reading" name={labels?.reading ?? t.ielts.skillReading} stroke="#10B981" strokeWidth={1.8} strokeDasharray="4 4" />
            <Line type="monotone" dataKey="writing" name={labels?.writing ?? t.ielts.skillWriting} stroke="#A78BFA" strokeWidth={1.8} strokeDasharray="4 4" />
            <Line type="monotone" dataKey="speaking" name={labels?.speaking ?? t.ielts.skillSpeaking} stroke="#F59E0B" strokeWidth={1.8} strokeDasharray="4 4" />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {data.length === 1 && (
        <p className="mt-2 text-center text-xs text-vibe-dim">
          {t.reports.trajectorySinglePointHint}
        </p>
      )}
    </div>
  );
}

export function SkillBarChartInner({ data }: SkillBarChartProps) {
  const { t } = useLocale();
  const isDark = useIsDarkMode();
  const axisColor = isDark ? "#94a3b8" : "#64748b";
  const barFill = isDark ? "#60A5FA" : "#1D4E89";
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
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
          <XAxis dataKey="skill" tick={{ fontSize: 12, fill: axisColor }} />
          <YAxis domain={[0, 9]} ticks={[0, 3, 6, 9]} tick={{ fontSize: 11, fill: axisColor }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} />
          <Bar dataKey="band" name={t.reports.averageBandLabel} fill={barFill} radius={[6, 6, 0, 0]} maxBarSize={48} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SkillRadarChartInner({ data }: SkillRadarChartProps) {
  const { t } = useLocale();
  const isDark = useIsDarkMode();
  const axisColor = isDark ? "#94a3b8" : "#64748b";
  const radarColor = isDark ? "#22D3EE" : "#0E7490";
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
          <PolarAngleAxis dataKey="skill" tick={{ fontSize: 11, fill: axisColor }} />
          <PolarRadiusAxis
            angle={45}
            domain={[0, 9]}
            ticks={[3, 6, 9]}
            tick={{ fontSize: 10, fill: axisColor }}
            axisLine={false}
          />
          <Radar
            name={t.reports.bandPrefix}
            dataKey="band"
            stroke={radarColor}
            fill={radarColor}
            fillOpacity={0.28}
            strokeWidth={2}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CriterionBarChartInner({ data }: CriterionBarChartProps) {
  const { t } = useLocale();
  const isDark = useIsDarkMode();
  const axisColor = isDark ? "#94a3b8" : "#64748b";
  const t1Color = isDark ? "#22D3EE" : "#0E7490";
  const t2Color = isDark ? "#60A5FA" : "#1D4E89";
  const spColor = isDark ? "#A78BFA" : "#7C3AED";
  if (data.length === 0) return null;
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 16, left: -16, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
          <XAxis dataKey="criterion" tick={{ fontSize: 11, fill: axisColor }} />
          <YAxis domain={[0, 9]} ticks={[0, 3, 6, 9]} tick={{ fontSize: 11, fill: axisColor }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} />
          <Legend wrapperStyle={{ fontSize: "11px" }} />
          <Bar dataKey="task1" name={t.reports.writingT1Short} fill={t1Color} radius={[4, 4, 0, 0]} maxBarSize={24} />
          <Bar dataKey="task2" name={t.reports.writingT2Short} fill={t2Color} radius={[4, 4, 0, 0]} maxBarSize={24} />
          <Bar dataKey="speaking" name={t.ielts.skillSpeaking} fill={spColor} radius={[4, 4, 0, 0]} maxBarSize={24} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
