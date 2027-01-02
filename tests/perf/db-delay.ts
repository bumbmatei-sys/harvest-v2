// A local TCP relay that holds every packet for a while in each direction, so each database round trip costs what it costs on a hosted database.
// Local measurements only.
import { connect, createServer, type Socket } from "node:net";

export async function delayedDatabase(databaseURL: string, roundTripMs: number) {
  const target = new URL(databaseURL), sockets = new Set<Socket>();
  const server = createServer((client) => {
    const upstream = connect(Number(target.port || 5432), target.hostname);
    for (const [from, to] of [[client, upstream], [upstream, client]] as const) {
      sockets.add(from);
      // Timers of one length fire in the order they were set, so the bytes stay in order.
      from.on("data", (chunk) => setTimeout(() => { if (!to.destroyed) to.write(chunk); }, roundTripMs / 2));
      from.on("end", () => setTimeout(() => to.end(), roundTripMs / 2));
      from.on("error", () => to.destroy());
      from.on("close", () => sockets.delete(from));
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No local port for the delay relay");
  const url = new URL(databaseURL); url.hostname = "127.0.0.1"; url.port = String(address.port);
  return { url: url.toString(), close: () => { for (const socket of sockets) socket.destroy(); server.close(); } };
}
