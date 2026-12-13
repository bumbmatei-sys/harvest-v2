import { getMessages } from "next-intl/server";
import { scopeNamespaces, type MessageScope } from "./client-namespaces.generated";
import { MessagesScope } from "./messages-scope";
import { pickMessages } from "./pick-messages";

/**
 * Gives the browser the message namespaces this part of the app uses, on top of the root layout's (Phase 8 speed: the whole catalogue used
 * to reach the browser on every full load). Each scope folder's layout renders this; scripts/i18n/client-messages.ts lists what each scope's
 * client components read and writes src/i18n/client-namespaces.generated.ts. Server components keep the whole catalogue.
 */
export async function ScopedMessages({ scope, children }: { scope: MessageScope; children: React.ReactNode }) {
  const paths: readonly string[] = scopeNamespaces[scope];
  if (!paths.length) return children;
  return <MessagesScope messages={pickMessages(await getMessages(), paths)}>{children}</MessagesScope>;
}
