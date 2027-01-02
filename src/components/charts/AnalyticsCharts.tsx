"use client";

import dynamic from "next/dynamic";
import { useLocale } from "@/components/providers/LocaleProvider";
import type {
  BandTrajectoryChartProps,
  CriterionBarChartProps,
  SkillBarChartProps,
  SkillRadarChartProps,
} from "./AnalyticsChartsInner";

export type {
  BandTrajectoryChartProps,
  CriterionBarChartProps,
  SkillBarChartProps,
  SkillRadarChartProps,
};

const DynamicBandTrajectoryChart = dynamic(
  () => import("./AnalyticsChartsInner").then((m) => m.BandTrajectoryChartInner),
  {
    ssr: false,
    loading: () => <div className="vibe-skeleton h-64 w-full" aria-hidden="true" />,
  },
);

const DynamicSkillBarChart = dynamic(
  () => import("./AnalyticsChartsInner").then((m) => m.SkillBarChartInner),
  {
    ssr: false,
    loading: () => <div className="vibe-skeleton h-60 w-full" aria-hidden="true" />,
  },
);

const DynamicSkillRadarChart = dynamic(
  () => import("./AnalyticsChartsInner").then((m) => m.SkillRadarChartInner),
  {
    ssr: false,
    loading: () => <div className="vibe-skeleton h-64 w-full" aria-hidden="true" />,
  },
);

const DynamicCriterionBarChart = dynamic(
  () => import("./AnalyticsChartsInner").then((m) => m.CriterionBarChartInner),
  {
    ssr: false,
    loading: () => <div className="vibe-skeleton h-64 w-full" aria-hidden="true" />,
  },
);

export function BandTrajectoryChart(props: BandTrajectoryChartProps) {
  const { t } = useLocale();
  if (props.data.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-vibe-border px-4 text-center text-sm text-vibe-dim">
        {props.emptyText ?? t.reports.bandTrajectoryEmpty}
      </div>
    );
  }
  return <DynamicBandTrajectoryChart {...props} />;
}

export function SkillBarChart(props: SkillBarChartProps) {
  const { t } = useLocale();
  if (props.data.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-vibe-border text-sm text-vibe-dim">
        {t.reports.noSkillDataYet}
      </div>
    );
  }
  return <DynamicSkillBarChart {...props} />;
}

export function SkillRadarChart(props: SkillRadarChartProps) {
  const { t } = useLocale();
  if (props.data.length === 0 || props.data.every((d) => !d.band)) {
    return (
      <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-vibe-border px-4 text-center text-sm text-vibe-dim">
        {t.reports.noSkillDataYet}
      </div>
    );
  }
  return <DynamicSkillRadarChart {...props} />;
}

export function CriterionBarChart(props: CriterionBarChartProps) {
  if (props.data.length === 0) return null;
  return <DynamicCriterionBarChart {...props} />;
}
