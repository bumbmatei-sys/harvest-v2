"use client";
import dynamic from "next/dynamic";
import { splitOptions } from "@/lib/split-options";
import type { ReportBarsCard as BarsCard } from "@/components/crm/reports/report-bars-card";
import type { ReportTrendCard as TrendCard } from "@/components/crm/reports/report-trend-card";
import type { PhoneViewsChart as ViewsChart } from "@/components/social/phone/phone-views-chart";
import type { PostSheet as PostSheetType } from "@/components/social/analytics/post-sheet";
import type { SeriesCard as SeriesCardType } from "@/components/social/analytics/series-card";
import type { StatCard as StatCardType } from "@/components/social/analytics/stat-card";
import type { StatSparkline as Sparkline } from "@/components/stat-sparkline";

// Phase 8 speed: the chart cards draw with recharts (with its d3, redux and decimal parts, about 400 kB unpacked). Imported from here they
// load as their own chunk, only on a page that draws one, instead of with every page that could. Same components and props; they still render
// on the server, and Next preloads the chunk of each one a page draws, so nothing changes on screen.
export type { ReportBar, ReportSeries } from "@/components/crm/reports/report-bars-card";
export type { TrendPoint, TrendSeries } from "@/components/crm/reports/report-trend-card";
export type { SparkPoint } from "@/components/stat-sparkline";

export const ReportBarsCard = dynamic(() => import("@/components/crm/reports/report-bars-card").then((module) => module.ReportBarsCard), splitOptions) as typeof BarsCard;
export const ReportTrendCard = dynamic(() => import("@/components/crm/reports/report-trend-card").then((module) => module.ReportTrendCard), splitOptions) as typeof TrendCard;
export const PhoneViewsChart = dynamic(() => import("@/components/social/phone/phone-views-chart").then((module) => module.PhoneViewsChart), splitOptions) as typeof ViewsChart;
export const PostSheet = dynamic(() => import("@/components/social/analytics/post-sheet").then((module) => module.PostSheet), splitOptions) as typeof PostSheetType;
export const SeriesCard = dynamic(() => import("@/components/social/analytics/series-card").then((module) => module.SeriesCard), splitOptions) as typeof SeriesCardType;
export const StatCard = dynamic(() => import("@/components/social/analytics/stat-card").then((module) => module.StatCard), splitOptions) as typeof StatCardType;
export const StatSparkline = dynamic(() => import("@/components/stat-sparkline").then((module) => module.StatSparkline), splitOptions) as typeof Sparkline;
