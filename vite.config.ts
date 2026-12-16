import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd());
  const readonly = env.VITE_READ_ONLY === "true" || env.VITE_WALLET_READONLY === "true";
  return {
    plugins: [
      react(),
      readonly && {
        name: "public-assets",
        apply: "build",
        generateBundle() {
          for (const fileName of [
            "mark.svg",
            "summit.png",
            "timberline.png",
            "grove.png",
            "THIRD_PARTY.txt",
          ]) {
            this.emitFile({ type: "asset", fileName, source: readFileSync("public/" + fileName) });
          }
        },
      },
    ],
    build: {
      copyPublicDir: !readonly,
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
