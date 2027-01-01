"use client";
import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** Only the map may fail: it says so and offers another try, and the list and the rest of the screen stay. */
export class MapBoundary extends Component<{ message: string; retryLabel: string; onRetry: () => void; failed?: boolean; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed && !this.props.failed) return this.props.children;
    return <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center" data-map-failed="">
      <p className="text-sm font-medium">{this.props.message}</p>
      <Button type="button" variant="outline" size="responsive" onClick={() => { this.props.onRetry(); this.setState({ failed: false }); }}>{this.props.retryLabel}</Button>
    </div>;
  }
}
