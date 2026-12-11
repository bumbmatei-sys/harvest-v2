"use client";
import { Eye, Heart, ClipboardList, MessageCircle, MousePointerClick, PlayCircle, Smartphone, TrendingUp, type LucideIcon } from "lucide-react";
import { Illustration } from "@/components/illustration/illustration";
import type { IllustrationName } from "@/components/illustration/illustrations";
import { cn } from "@/lib/utils";
import type { AdGoal } from "@/lib/ads/ads";

/** The icon tile used beside each objective in the picker. */
export const objectiveIcon: Record<AdGoal, LucideIcon> = {
  awareness: Eye, traffic: MousePointerClick, engagement: Heart, video_views: PlayCircle, lead_generation: ClipboardList, messages: MessageCircle, conversions: TrendingUp, app_promotion: Smartphone,
};

/** The picture for each objective, from the shared illustration system (founder exception, 11 Dec 2026). */
export const objectiveIllustration: Record<AdGoal, IllustrationName> = {
  awareness: "adAwareness", traffic: "adTraffic", engagement: "adEngagement", video_views: "adVideoViews", lead_generation: "adLeadGeneration", messages: "adMessages",
  conversions: "adConversions", app_promotion: "adAppPromotion",
};

/** The spot illustration for an objective, or the generic target while none is chosen. */
export function ObjectiveArt({ objective, className }: { objective: AdGoal | null; className?: string }) {
  return <div aria-hidden="true" data-slot="objective-art" data-objective={objective ?? "none"} className={cn("flex w-full max-w-60 items-center justify-center", className)}>
    <Illustration name={objective ? objectiveIllustration[objective] : "adObjective"} size="lg" />
  </div>;
}
