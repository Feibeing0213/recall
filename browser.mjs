import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { preview } from "vite";
import a from "node:assert/strict";
import pkg from "./package.json" with { type: "json" };
import example from "./src/example.json" with { type: "json" };
fs.mkdirSync("work", { recursive: true });
let version = 1;
const legacy = process.env.TEST_V1 === "1";
const stable = "5a1a6a0a3d5d65dce969c9d44a671b86a559faa7";
const snapshot = new Map();
if (legacy)
  for (const file of execFileSync(
    "git",
    ["ls-tree", "--full-tree", "-r", "--name-only", stable],
    { encoding: "utf8" },
  )
    .trim()
    .split("\n")) {
    snapshot.set(
      "/recall/" + file,
      execFileSync("git", ["show", stable + ":" + file]),
    );
  }
const server = await preview({
  configFile: false,
  base: "/recall/",
  preview: {
    cors: { origin: /localhost|127\.0\.0\.1/ },
    host: "127.0.0.1",
    port: 4591,
    strictPort: true,
  },
  plugins: [
    {
      name: "update",
      configurePreviewServer(s) {
        s.middlewares.use((req, res, next) => {
          const path = req.url === "/recall/" ? "/recall/index.html" : req.url;
          if (version !== 1 || !snapshot.has(path)) return next();
          const ext = path.split(".").pop();
          res.setHeader(
            "Content-Type",
            {
              js: "application/javascript",
              html: "text/html; charset=utf-8",
              css: "text/css",
              webmanifest: "application/manifest+json",
              png: "image/png",
            }[ext] || "application/octet-stream",
          );
          res.end(snapshot.get(path));
        });
        s.middlewares.use("/recall/sw.js", (req, res) => {
          res.setHeader("Content-Type", "text/javascript");
          res.end(
            fs
              .readFileSync("dist/sw.js", "utf8")
              .replace("key=prefix+", "key=prefix+'" + version + "'+"),
          );
        });
      },
    },
  ],
});
const url = "http://127.0.0.1:4591/recall/",
  dir = fs.mkdtempSync("work/profile-");
let ctx, p;
async function launch(offline = false) {
  ctx = await chromium.launchPersistentContext(dir, {
    channel: process.env.BROWSER_CHANNEL || "msedge",
    timeout: 30000,
    headless: true,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    offline,
  });

  p = ctx.pages()[0];
  p.setDefaultTimeout(20000);
  p.on("pageerror", console.error);
  p.on("dialog", async (d) => {
    console.log(d.message());
    await d.accept();
  });
  await p.goto(url);
  await p.locator("h1").waitFor();
}
const click = (name) => p.getByRole("button", { name, exact: true }).click();
async function fit() {
  a.ok(
    await p.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        Array.from(
          document.querySelectorAll("nav button,footer button,.go"),
        ).every((el) => {
          let r = el.getBoundingClientRect();
          return (
            r.left >= 0 &&
            r.right <= innerWidth &&
            el.contains(
              document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
            )
          );
        }),
    ),
  );
}
async function backup() {
  let event = p.waitForEvent("download");
  await click("导出完整备份");
  let f = await event;
  return JSON.parse(fs.readFileSync(await f.path(), "utf8"));
}
async function upload(data) {
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "file.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
}
try {
  await launch();
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  a.equal(
    await p.evaluate(async () => (await navigator.serviceWorker.ready).scope),
    url,
  );
  await p.screenshot({ path: "work/home.png" });
  for (let width of [320, 375, 390, 430]) {
    await p.setViewportSize({ width, height: 844 });
    for (let title of ["今日复习", "知识库", "学习统计", "设置"]) {
      await click(title);
      await fit();
    }
  }
  await click("今日复习");
  await click(legacy ? "开始复习" : "开始学习");
  await click("显示答案");
  await fit();
  await p
    .locator("footer button")
    .nth(legacy ? 3 : 2)
    .click();
  await click("撤销");
  await p.getByText(/肽键/).waitFor();
  await click("显示答案");
  await p.locator("footer button").nth(0).click();
  await p.getByText(/RNA 与/).waitFor();
  await click("退出");
  await p.reload();
  await click("设置");
  let orig = await backup();
  a.equal(orig.data.logs.length, 1);
  await click("知识库");
  await p.getByLabel("切换收藏").first().click();
  await click("设置");
  if (legacy) await p.locator('input[name="retention"]').fill("88");
  await click("保存设置");
  await p.getByText("已保存").waitFor();
  await click("知识库");
  let cards = Array.from({ length: 1200 }, (_, i) => ({
    ...example.cards[0],
    id: "b" + i,
  }));
  let pic = {
    ...example.cards[1],
    type: "image_occlusion",
    mask: [0.1, 0.1, 0.5, 0.5],
    image:
      "data:image/png;base64," +
      fs.readFileSync("dist/180.png").toString("base64"),
    front: "**遮挡** $x^2$ H~2~O <script>alert(1)</script>",
  };
  await upload({ schemaVersion: 1, cards: [pic, ...cards] });
  await click("更新并保留记录");
  await p.getByText("全选 1220").waitFor();
  await upload({ schemaVersion: 1, cards });
  await p.getByText(/库内重复 1200/).waitFor();
  await click("跳过重复并导入");
  await p.getByText(/导入完成/).waitFor();
  await click("设置");
  let big = await backup();
  a.equal(big.data.rows.length, 1220);
  a.deepEqual(big.data.logs, orig.data.logs);
  await upload(orig);
  await p.waitForTimeout(400);
  a.equal((await backup()).data.rows.length, 20);
  await upload(big);
  await p.waitForTimeout(450);
  let restored = await backup();
  a.deepEqual(restored.data.rows, big.data.rows);
  console.log("layout, review, undo, import, duplicate, restore passed");
  version = 2;
  await p.evaluate(async () => {
    let reg = await navigator.serviceWorker.ready;
    await reg.update();
  });
  await p.waitForFunction(
    async () => !!(await navigator.serviceWorker.ready).waiting,
  );
  await p.waitForFunction(
    async () =>
      (await navigator.serviceWorker.ready).waiting?.state === "installed",
  );
  await p.close();
  await pAfterActivation();
  async function pAfterActivation() {
    // Keep the origin closed until Chromium releases the old controller.
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await ctx.close();
    await launch();
    await p.reload();
    await click("设置");
    await p.getByText("Recall v" + pkg.version, { exact: true }).waitFor();
  }
  const upgraded = await backup();
  a.equal(upgraded.backupVersion, 3);
  if (legacy) {
    const { schedule, ...unchanged } = upgraded.data.rows[0];
    a.equal(schedule.initial, 1);
    a.ok(schedule.pending && schedule.extra && !schedule.rolling);
    const copy = structuredClone(upgraded.data);
    copy.rows[0] = unchanged;
    copy.rev--;
    a.deepEqual(copy.prefs.intervals, [3, 7, 14]);
    delete copy.prefs.intervals;
    a.deepEqual(copy, restored.data);
  } else a.deepEqual(upgraded.data, restored.data);
  a.equal(upgraded.data.prefs.retention, legacy ? 88 : 90);
  a.equal(upgraded.data.logs[0].grade, 1);
  a.equal(upgraded.data.rows[0].star, true);
  version = 3;
  await p.evaluate(async () => {
    await (await navigator.serviceWorker.ready).update();
  });
  await click("更新并重载");
  await p.waitForFunction(async () =>
    (await caches.keys()).some((k) => k.includes("/:3")),
  );
  await p.waitForFunction(
    () => document.querySelector("h1")?.textContent === "今日复习",
  );
  await ctx.close();
  await launch(true);
  await p.emulateMedia({ colorScheme: "dark" });
  a.equal(
    await p.evaluate(() => getComputedStyle(document.body).backgroundColor),
    "rgb(25, 30, 27)",
  );
  await p.screenshot({ path: "work/today.png" });
  for (const width of [320, 375, 390, 430]) {
    await p.setViewportSize({ width, height: 844 });
    await fit();
  }
  await click("继续学习");
  await p.locator("[data-mask]").waitFor();
  await p.locator(".katex").waitFor();
  await p.locator(".rich strong").waitFor();
  await p.locator("sub").first().waitFor();
  await p.locator("[data-mask]").click();
  await fit();
  a.equal(await p.locator("[data-mask]").count(), 0);
  await p.locator("footer button").nth(2).click();
  await p.getByText(/为什么酶/).waitFor();
  await click("退出");
  await click("设置");
  const learned = await backup();
  a.equal(learned.data.logs.length, 2);
  a.ok(learned.data.rows[1].schedule.rolling);
  await click("今日复习");
  await click("开始复习");
  await p.getByText(/肽键/).waitFor();
  await click("显示答案");
  a.equal(await p.locator("footer button").count(), 3);
  await p.locator("footer button").nth(1).click();
  await click("显示答案");
  await p.locator("footer button").nth(2).click();
  await p.getByText("本轮完成").waitFor();
  await click("撤销");
  await click("退出");
  await ctx.close();
  await launch(true);
  await click("继续学习");
  await p.getByText(/为什么酶/).waitFor();
  await click("退出");
  await click("继续复习");
  await p.getByText(/肽键/).waitFor();
  await click("显示答案");
  await p.locator("footer button").nth(2).click();
  await click("返回");
  await click("设置");
  const finished = await backup();
  a.ok(
    finished.data.rows[0].schedule.extra &&
      finished.data.rows[0].schedule.rolling,
  );
  a.equal(finished.data.logs.length, 4);
  // Finish the daily round, hand off to review and verify interleaving offline.
  await p.locator('input[name="newLimit"]').fill("4");
  await click("保存设置");
  await p.getByText("已保存").waitFor();
  await click("今日复习");
  await click("继续学习");
  for (const g of [0, 1]) {
    await click("显示答案");
    await p.locator("footer button").nth(g).click();
  }
  await p.getByText(/首次学习已完成/).waitFor();
  await click("开始复习");
  await p.getByText(/为什么酶/).waitFor();
  await click("显示答案");
  await p.locator("footer button").first().click();
  await p.getByText(/转氨酶常用/).waitFor();
  await click("退出");
  await p.reload();
  await click("继续复习");
  await p.getByText(/转氨酶常用/).waitFor();
  await click("退出");
  await click("设置");
  const fixture = await backup();
  const row = fixture.data.rows[1];
  const oldDate = row.schedule.rolling;
  await p.locator('input[name="intervals"]').fill("2，5");
  await click("保存设置");
  await p.getByText("已保存").waitFor();
  const changed = await backup();
  a.deepEqual(changed.data.prefs.intervals, [2, 5]);
  a.equal(changed.data.rows[1].schedule.rolling, oldDate);
  // Supply an overdue final-stage task in the isolated profile.
  const task = changed.data.rows[1].schedule;
  Object.assign(task, {
    first: "2025-01-01",
    mastered: "2025-01-01",
    stage: 2,
    interval: 5,
    rolling: "2025-01-08",
  });
  await upload(changed);
  await p.waitForFunction(
    () => document.querySelector('input[name="intervals"]')?.value === "2，5",
  );
  await p.waitForTimeout(500);
  await click("今日复习");
  await click("继续复习");
  await p.locator("[data-mask]").click();
  await p.locator("footer button").nth(2).click();
  await p.getByText(/转氨酶常用/).waitFor();
  await click("退出");
  await p.reload();
  await p.locator("summary").filter({ hasText: "已掌握" }).click();
  await p.getByLabel("已掌握课程").selectOption({ label: "生物化学" });
  await p.getByLabel("已掌握章节").selectOption({ label: "核酸" });
  await click("集中复习 · 1");
  await p.locator("[data-mask]").waitFor();
  await click("退出");
  await p.locator("summary").filter({ hasText: "已掌握" }).click();
  await click("随机抽查");
  await p.locator("[data-mask]").click();
  await p.locator("footer button").first().click();
  await click("返回");
  await p.locator("summary").filter({ hasText: "已掌握" }).click();
  await click("重新加入计划");
  await p.getByText("已掌握 · 0 张").waitFor();
  await click("设置");
  const rejoined = (await backup()).data.rows[1].schedule;
  a.equal(rejoined.stage, 1);
  a.equal(rejoined.interval, 2);
  a.ok(!rejoined.completed);
  console.log(
    "offline custom stages, completion, spot check and restart passed",
  );
  console.log(
    "update, offline relaunch, dark, rich text, occlusion, persistence passed",
  );
} finally {
  await ctx?.close();
  server.httpServer.close();
}
