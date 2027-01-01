import { StaffShell } from "@/components/platform/staff-shell";

// The staff side menu stands beside this page.
export default function StaffMenuLayout({ children }: { children: React.ReactNode }) {
  return <StaffShell>{children}</StaffShell>;
}
