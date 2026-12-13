// Preserve v1 hashed public resources during the first Pages handover.
// Run after build so these online fallbacks stay out of the new precache.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
const stable = "5a1a6a0a3d5d65dce969c9d44a671b86a559faa7";
const paths = execFileSync(
  "git",
  ["ls-tree", "--full-tree", "-r", "--name-only", stable, "assets"],
  { encoding: "utf8" },
)
  .trim()
  .split("\n");
for (const path of paths) {
  if (!/^assets\/[\w.-]+\.(js|css|woff2?|ttf)$/.test(path)) throw Error(path);
  if (!fs.existsSync("dist/" + path))
    fs.writeFileSync(
      "dist/" + path,
      execFileSync("git", ["show", stable + ":" + path]),
    );
}
