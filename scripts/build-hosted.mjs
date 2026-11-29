import { build } from "vite";
import { readdir, readFile, writeFile, mkdir, cp } from "node:fs/promises";
import path from "node:path";

const hostedDefine = {
  "import.meta.env.VITE_ENABLE_LIVE": JSON.stringify("false"),
};
await build({ define: hostedDefine });
const assets = {};
const types = {
  ".html": "text/html;charset=utf-8",
  ".js": "text/javascript;charset=utf-8",
  ".css": "text/css;charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".json": "application/json",
  ".woff2": "font/woff2",
};
async function collect(directory) {
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, item.name);
    if (item.isDirectory()) await collect(file);
    else {
      const bytes = await readFile(file);
      assets["/" + path.relative("dist", file).split(path.sep).join("/")] = {
        type: types[path.extname(file)] ?? "application/octet-stream",
        data: bytes.toString("base64"),
      };
    }
  }
}
await collect("dist");
await mkdir("cloud", { recursive: true });
await writeFile(
  "cloud/assets.generated.mjs",
  `export default ${JSON.stringify(assets)};\n`,
);
await build({
  define: hostedDefine,
  build: {
    ssr: "cloud/worker.mjs",
    outDir: "dist/server",
    emptyOutDir: true,
    minify: true,
    rollupOptions: { output: { entryFileNames: "index.js" } },
  },
  ssr: { noExternal: true },
});
await mkdir("dist/.openai", { recursive: true });
await cp(".openai/hosting.json", "dist/.openai/hosting.json");
await cp("drizzle", "dist/.openai/drizzle", { recursive: true });
console.log(
  `Hosted Worker built with ${Object.keys(assets).length} assets; private learner files are not included.`,
);
