"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { socialApi, type ApprovalView } from "@/lib/social/api";

/** The posts waiting for a decision. A role that may not decide gets no list and no buttons: the server answers its neutral 404. */
export function useApprovals(tenantId: string, reloadKey: number) {
  const api = useMemo(() => socialApi(tenantId), [tenantId]);
  const [approvals, setApprovals] = useState<ApprovalView[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void api.approvals(controller.signal).then((response) => setApprovals(response.approvals)).catch(() => { if (!controller.signal.aborted) setApprovals([]); });
    return () => controller.abort();
  }, [api, reloadKey]);
  const approve = useCallback((approval: ApprovalView) => api.decideApproval(approval.id, { decision: "approve", version: approval.version }), [api]);
  const decline = useCallback((approval: ApprovalView, note: string) => api.decideApproval(approval.id, { decision: "reject", version: approval.version, note }), [api]);
  return { approvals, approve, decline };
}
