"use client";
import dynamic from "next/dynamic";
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
//
// Every split part here and in lazy-rich-text-editor, lazy-calendar, settings-host and notifications-button passes `loading: () => null`
// (next/dynamic needs the options written out in place). With server rendering on and no `loading`, next/dynamic adds no Suspense boundary,
// so a part that mounts in the browser before its chunk arrives (a picker shown after a click) suspends the nearest boundary above it: the
// update waits, or a section's loading screen replaces the page. The empty `loading` gives each part its own boundary; it still renders on
// the server and keeps its server HTML while hydrating.
// The phone views chart holds its height instead of rendering nothing, so what sits below it stays put.
export type { ReportBar, ReportSeries } from "@/components/crm/reports/report-bars-card";
export type { TrendPoint, TrendSeries } from "@/components/crm/reports/report-trend-card";
export type { SparkPoint } from "@/components/stat-sparkline";

export const ReportBarsCard = dynamic(() => import("@/components/crm/reports/report-bars-card").then((module) => module.ReportBarsCard), { loading: () => null }) as typeof BarsCard;
export const ReportTrendCard = dynamic(() => import("@/components/crm/reports/report-trend-card").then((module) => module.ReportTrendCard), { loading: () => null }) as typeof TrendCard;
export const PhoneViewsChart = dynamic(() => import("@/components/social/phone/phone-views-chart").then((module) => module.PhoneViewsChart), { loading: () => <div className="h-[268px]" aria-hidden="true" /> }) as typeof ViewsChart;
export const PostSheet = dynamic(() => import("@/components/social/analytics/post-sheet").then((module) => module.PostSheet), { loading: () => null }) as typeof PostSheetType;
export const SeriesCard = dynamic(() => import("@/components/social/analytics/series-card").then((module) => module.SeriesCard), { loading: () => null }) as typeof SeriesCardType;
export const StatCard = dynamic(() => import("@/components/social/analytics/stat-card").then((module) => module.StatCard), { loading: () => null }) as typeof StatCardType;
export const StatSparkline = dynamic(() => import("@/components/stat-sparkline").then((module) => module.StatSparkline), { loading: () => null }) as typeof Sparkline;
