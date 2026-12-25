import { AppBaseProvider } from "@/components/public-ministry/app-base";
import { publicAppBase } from "@/lib/site-address";

// Every public page under /@handle: its links to the app carry the app address while a separate website address is set.
export default function PublicHandleLayout({ children }: { children: React.ReactNode }) {
  return <AppBaseProvider base={publicAppBase()}>{children}</AppBaseProvider>;
}
