import fs from "node:fs";
import { PNG } from "pngjs";
import { createHash } from "node:crypto";
for (let n of [180, 192, 512]) {
  let p = new PNG({ width: n, height: n });
  for (let i = 0; i < n * n; i++) {
    let x = (i % n) / n - 0.5,
      y = Math.floor(i / n) / n - 0.5;
    let rect = (a, b) =>
      Math.hypot(
        Math.max(0, Math.abs(a) - 0.145),
        Math.max(0, Math.abs(b) - 0.21),
      ) < 0.055;
    p.data.set(
      [
        ...(rect(x - 0.055, y - 0.04)
          ? Math.abs(x - 0.055) < 0.104 &&
            (Math.abs(y + 0.02) < 0.02 || Math.abs(y - 0.075) < 0.02)
            ? [56, 94, 78]
            : [252, 250, 238]
          : rect(x - 0.23 * y + 0.09, y + 0.065)
            ? [161, 197, 167]
            : [56, 94, 78]),
        255,
      ],
      4 * i,
    );
  }
  fs.writeFileSync("dist/" + n + ".png", PNG.sync.write(p));
}
let files = fs
  .readdirSync("dist", { recursive: true })
  .filter((f) => fs.statSync("dist/" + f).isFile() && f !== "sw.js")
  .map((f) => f.replaceAll("\\", "/"));
files.sort();

const worker = fs.readFileSync("service-worker.js", "utf8");
const hash = createHash("sha256").update(worker);
files.forEach((f) => hash.update(f).update(fs.readFileSync("dist/" + f)));
const digest = createHash("sha256")
  .update(fs.readFileSync("dist/index.html"))
  .digest("base64");
fs.writeFileSync(
  "dist/sw.js",
  `const prefix='recall:'+registration.scope+':',key=prefix+'${hash.digest("hex")}'
const files=${JSON.stringify(files)},indexIntegrity='sha256-${digest}'
${worker}`,
);
