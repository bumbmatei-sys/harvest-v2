import { receiveWebVitals } from "@/server/web-vitals";
export const dynamic = "force-dynamic";
// Phase 8 speed measurement: the browser's Web Vitals reports (src/components/web-vitals-reporter.tsx). 404 unless HARVEST_WEB_VITALS=enabled.
export function POST(request: Request) {
  return receiveWebVitals(request);
}
