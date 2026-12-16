import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { liveManifest, rpcUrl } from "./src/deployment.ts";
export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd());
  const readonly = env.VITE_READ_ONLY === "true" || env.VITE_WALLET_READONLY === "true";
  const live = env.VITE_LIVE_TESTNET === "true";
  const fieldnet = env.VITE_FIELDNET === "true";
  if ((live && readonly) || (fieldnet && !live))
    throw Error("Choose one deployment mode. Fieldnet requires the live testnet build.");
  const browserRpc = live ? rpcUrl(env.VITE_BASE_RPC, fieldnet) : "";
  const manifest =
    live && command === "build"
      ? liveManifest(
          JSON.parse(
            readFileSync(process.env.CAIRN_DEPLOYMENT_FILE || "public/deployment.json", "utf8"),
          ),
          fieldnet,
        )
      : null;
  return {
    define: {
      __CAIRN_RPC__: JSON.stringify(browserRpc),
      __CAIRN_DEPLOYMENT__: JSON.stringify(manifest ? JSON.stringify(manifest) : ""),
    },
    plugins: [
      react(),
      (readonly || live) && {
        name: "public-assets",
        apply: "build",
        generateBundle() {
          for (const fileName of [
            "mark.svg",
            "summit.png",
            "timberline.png",
            "grove.png",
            "THIRD_PARTY.txt",
          ])
            this.emitFile({ type: "asset", fileName, source: readFileSync("public/" + fileName) });
          if (manifest)
            this.emitFile({
              type: "asset",
              fileName: "deployment.json",
              source: JSON.stringify(manifest, null, 2) + "\n",
            });
        },
      },
    ],
    build: {
      copyPublicDir: !readonly && !live,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [{ name: "react", test: /node_modules\/(react|react-dom|scheduler)\// }],
          },
        },
      },
    },
    server: { host: "127.0.0.1", port: 5173, strictPort: true },
  };
});
