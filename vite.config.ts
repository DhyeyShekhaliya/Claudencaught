import { networkInterfaces } from "node:os";
import { defineConfig } from "vite";

/** First non-internal IPv4 address — what phones on the same Wi-Fi use to reach this laptop. */
function lanIp() {
  for (const list of Object.values(networkInterfaces())) {
    for (const i of list ?? []) if (i.family === "IPv4" && !i.internal) return i.address;
  }
  return "localhost";
}

// Game traffic (/parties/...) is proxied to the local game server, so the whole game is
// reachable on ONE address: localhost, the LAN IP, or a tunnel URL.
const proxy = { "/parties": { target: "http://127.0.0.1:1999", ws: true, changeOrigin: true } };

export default defineConfig({
  define: { __LAN_IP__: JSON.stringify(lanIp()) },
  server: { host: true, port: 5173, allowedHosts: true, proxy },
  preview: { host: true, port: 5173, allowedHosts: true, proxy },
});
