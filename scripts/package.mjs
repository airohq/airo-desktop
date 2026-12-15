import { packager } from "@electron/packager";
import { readFile, writeFile } from "node:fs/promises";
const { name, version, productName } = JSON.parse(
  await readFile("package.json", "utf8"),
);
const electron = JSON.parse(
  await readFile("node_modules/electron/package.json", "utf8"),
);
await writeFile(
  "dist/package.json",
  JSON.stringify({ name, version, productName, main: "main.js" }),
);
console.log(
  await packager({
    dir: "dist",
    name: productName,
    out: "release",
    electronVersion: electron.version,
    appBundleId: "com.airohq.desktop",
    icon: process.platform === "darwin" ? "brand/airo.icns" : undefined,
    asar: true,
    overwrite: true,
    prune: false,
  }),
);
