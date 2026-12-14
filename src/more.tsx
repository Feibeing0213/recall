import { useEffect, useState } from "react";
import {
  intervalSchema,
  restart,
  dates as taskDates,
  day,
  type Data,
  type Row,
} from "./core";
import { download, read, type Props } from "./library";
import { restore } from "./backup";
function missed(d: Data, since = 0) {
  let m = new Map<string, number>();
  for (let l of d.logs)
    if (l.grade === 1 && !l.practice && l.time >= since)
      m.set(l.id, 1 + (m.get(l.id) || 0));
  return d.rows
    .filter((r) => m.has(r.item.id))
    .map((r) => ({ r, n: m.get(r.item.id)! }))
    .sort((a, b) => b.n - a.n);
}
export function Practice({
  d,
  start,
}: {
  d: Data;
  start: (rows: Row[], practice: boolean) => void;
}) {
  let [s, S] = useState(""),
    [c, C] = useState("");
  let rows = d.rows.filter(
    ({ item: i }) => (!s || s === i.subject) && (!c || c === i.chapter),
  );
  return (
    <section>
      <h2>强化练习</h2>
      <small>独立练习，不改变长期复习计划</small>
      <div className="flex gap-2 flex-wrap my-3">
        {["近 7 天错题", "高频遗忘", "我的收藏", "随机 10 张"].map((v, j) => (
          <button
            key={v}
            onClick={() => {
              let all = d.rows.slice();
              for (let k = all.length - 1; k > 0; k--) {
                let l = Math.floor(Math.random() * (k + 1));
                [all[k], all[l]] = [all[l], all[k]];
              }
              start(
                j === 3
                  ? all.slice(0, 10)
                  : j === 2
                    ? d.rows.filter((r) => r.star)
                    : missed(d, j ? 0 : Date.now() - 604800000)
                        .filter((x) => !j || x.n >= 2)
                        .map((x) => x.r),
                true,
              );
            }}
          >
            {v}
          </button>
        ))}
      </div>
      <details>
        <summary>课程与章节专项</summary>
        <select
          value={s}
          onChange={(e) => {
            S(e.target.value);
            C("");
          }}
        >
          <option value="">全部课程</option>
          {d.groups.map((g) => (
            <option key={g.subject}>{g.subject}</option>
          ))}
        </select>
        <select value={c} onChange={(e) => C(e.target.value)}>
          <option value="">全部章节</option>
          {d.groups
            .find((g) => g.subject === s)
            ?.chapters.map((y) => (
              <option key={y}>{y}</option>
            ))}
        </select>
        <button onClick={() => start(rows, true)}>
          专项练习 · {rows.length} 张
        </button>
      </details>
    </section>
  );
}
export function Stats({ d }: { d: Data }) {
  let [n, N] = useState(7),
    [hint, H] = useState("");
  let counts = new Map<string, number>();
  d.logs
    .filter((l) => !l.practice)
    .forEach((l) =>
      counts.set(day(l.time), 1 + (counts.get(day(l.time)) || 0)),
    );
  function dates(start: number, len: number) {
    return Array.from({ length: len }, (_, j) => {
      let t = new Date();
      t.setDate(t.getDate() + start + j);
      return t;
    });
  }
  function chart(future: boolean) {
    let datesList = future ? dates(1, 7) : dates(1 - n, n);
    let vals = datesList.map((t) =>
      future
        ? d.rows.filter((r) => taskDates(r.schedule).includes(day(+t))).length
        : counts.get(day(+t)) || 0,
    );
    return (
      <>
        <div className="flex gap-1 items-end my-4">
          {vals.map((v, j) => (
            <div
              key={j}
              className="flex-1 text-center"
              onClick={() =>
                H(datesList[j].toLocaleDateString() + " · " + v + " 次")
              }
            >
              {vals.length === 7 && v}
              <div
                style={{
                  height: 3 + (85 * v) / Math.max(1, ...vals),
                  background: "var(--accent)",
                  opacity: v ? 1 : 0.15,
                  borderRadius: 5,
                }}
              />
              <small>
                {vals.length === 7 || j % 6 === 0
                  ? datesList[j].getDate()
                  : " "}
              </small>
            </div>
          ))}
        </div>
        <small>
          共 {vals.reduce((a, b) => a + b, 0)} 次　{hint}
        </small>
      </>
    );
  }
  return (
    <>
      <section>
        <h2>每日复习</h2>
        {[7, 30].map((v) => (
          <button
            key={v}
            className={n === v ? "active" : ""}
            onClick={() => N(v)}
          >
            {v} 天
          </button>
        ))}
        {chart(false)}
        <small>按正式评分次数统计，不含强化练习</small>
      </section>
      <section>
        <h2>未来 7 天到期</h2>
        {chart(true)}
      </section>
      <section>
        <h2>学习热力图 · 近 84 天</h2>
        <div className="grid grid-cols-14 gap-1">
          {dates(-83, 84).map((t) => {
            let v = counts.get(day(+t)) || 0;
            return (
              <div
                key={+t}
                title={t.toLocaleDateString() + " " + v}
                className="aspect-square rounded"
                style={{
                  background: "var(--accent)",
                  opacity: v ? Math.min(1, 0.3 + v / 30) : 0.1,
                }}
              />
            );
          })}
        </div>
        <small>从左到右，颜色越深复习越多</small>
      </section>
      <section>
        <h2>高频遗忘</h2>
        {missed(d)
          .slice(0, 10)
          .map(({ r, n }) => (
            <p key={r.item.id}>
              {n} 次 · {r.item.front}
            </p>
          ))}
        {!missed(d).length && "暂无遗忘记录"}
      </section>
      <section>
        <h2>章节状态</h2>
        <small>未学 / 当日巩固 / 长期复习 / 已掌握</small>
        {d.groups.map((g) => {
          let rows = d.rows.filter((r) => r.item.subject === g.subject);
          return (
            <article key={g.subject}>
              {g.subject} · {rows.length} 张
              {g.chapters.map((c) => (
                <p key={c}>
                  {c}　
                  {[0, 1, 2, 3]
                    .map(
                      (s) =>
                        rows.filter(
                          (r) =>
                            r.item.chapter === c &&
                            (!r.schedule
                              ? 0
                              : r.schedule.completed
                                ? 3
                                : !r.schedule.mastered || r.schedule.tail
                                  ? 1
                                  : 2) === s,
                        ).length,
                    )
                    .join(" / ")}
                </p>
              ))}
            </article>
          );
        })}
      </section>
    </>
  );
}
export function Prefs({ d, commit }: Props) {
  let [msg, M] = useState(""),
    [ready, Ready] = useState(false);
  useEffect(() => {
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.ready.then(() => Ready(true));
  }, []);
  return (
    <>
      <section>
        <h2>复习偏好</h2>
        <small>首次忘记的卡片次日额外巩固。全部阶段通过后停止自动复习。</small>
        <form
          key={d.rev}
          onSubmit={async (e) => {
            e.preventDefault();
            let data = new FormData(e.currentTarget);
            const parts = String(data.get("intervals"))
              .trim()
              .split(/[,，、]/)
              .map((x) => x.trim());
            const result = intervalSchema.safeParse(parts.map(Number));
            if (!result.success || parts.some((x) => !/^\d+$/.test(x)))
              return M("请用逗号分隔，每个阶段填写 1 至 36500 的整数天数。");
            if (
              await commit((x) => {
                for (let k of ["newLimit", "size"] as const)
                  x.prefs[k] = Number(data.get(k));
                x.prefs.intervals = result.data;
                x.prefs.theme = String(data.get("theme"));
              })
            )
              M("已保存");
          }}
        >
          {(["newLimit", "size"] as const).map((k, i) => (
            <label key={k}>
              {["每日新卡上限", "卡片字号 px"][i]}
              <input
                type="number"
                required
                name={k}
                min={[0, 14][i]}
                max={[9999, 32][i]}
                defaultValue={d.prefs[k]}
              />
            </label>
          ))}
          <label>
            长期复习间隔（天）
            <input
              name="intervals"
              required
              defaultValue={d.prefs.intervals.join("，")}
              onChange={() => M("")}
            />
          </label>
          <small>
            每个数字代表一个阶段，用逗号分隔。增删数字可改变阶段数量。仅影响后续新任务，已有日期不变，模糊重练保留原间隔。
          </small>
          主题
          <select name="theme" defaultValue={d.prefs.theme}>
            <option value="auto">跟随系统</option>
            <option value="dark">深色</option>
            <option value="light">浅色</option>
          </select>
          <button className="primary">保存设置</button> {msg}
        </form>
      </section>
      <section>
        <h2>本地数据</h2>
        <p>清理网站数据可能丢失题库及记录，请定期导出完整备份。</p>
        <button
          onClick={() => download("backup.json", { backupVersion: 3, data: d })}
        >
          导出完整备份
        </button>{" "}
        <label className="btn">
          恢复备份
          <input
            hidden
            type="file"
            accept=".json"
            onChange={async (e) => {
              let f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                let data = restore(await read(f));
                if (
                  confirm(
                    "将用 " +
                      data.rows.length +
                      " 张卡、" +
                      data.logs.length +
                      " 条记录和备份设置替换全部本地数据。确定恢复？",
                  ) &&
                  (await commit((x) => Object.assign(x, data, { rev: x.rev })))
                )
                  alert("恢复成功");
              } catch (err) {
                alert("无效备份 " + String(err).slice(0, 300));
              }
            }}
          />
        </label>
      </section>
      <section>
        <h2>安装到 iPhone</h2>
        <p>
          {ready
            ? "✓ 离线资源已就绪"
            : "离线资源尚未就绪，请保持联网并使用 HTTPS 生产版"}
        </p>
        在 Safari 打开 HTTPS 网址，点击分享，选择「添加到主屏幕」，开启「作为
        Web App
        打开」（如有），点击添加。首次从主屏幕联网打开，等待离线资源缓存后再断网。
      </section>
    </>
  );
}

export function Completed({
  d,
  commit,
  start,
}: Props & { start: (rows: Row[], practice: boolean) => void }) {
  const [subject, S] = useState(""),
    [chapter, C] = useState(""),
    [q, Q] = useState(""),
    [max, N] = useState(20);
  const all = d.rows.filter((r) => r.schedule?.completed);
  const rows = all.filter(
    ({ item: i }) =>
      (!subject || i.subject === subject) &&
      (!chapter || i.chapter === chapter) &&
      i.front.includes(q),
  );
  const groups = [...new Set(all.map((r) => r.item.subject))];
  const chapters = [
    ...new Set(
      all.filter((r) => r.item.subject === subject).map((r) => r.item.chapter),
    ),
  ];
  function rejoin(list: Row[]) {
    if (
      !confirm(
        "将 " +
          list.length +
          " 张卡片重新加入第一阶段，" +
          d.prefs.intervals[0] +
          " 天后复习。保留学习记录。",
      )
    )
      return;
    const t = Date.now();
    void commit((x) => list.forEach((r) => restart(x, r.item.id, t)));
  }
  return (
    <section>
      <details>
        <summary className="font-semibold cursor-pointer">
          已掌握 · {all.length} 张
        </summary>
        <small>已完成当前计划，仍可随时抽查。抽查不改变复习计划。</small>
        {!!all.length && (
          <>
            <select
              aria-label="已掌握课程"
              value={subject}
              onChange={(e) => {
                S(e.target.value);
                C("");
              }}
            >
              <option value="">全部课程</option>
              {groups.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
            {subject && (
              <select
                aria-label="已掌握章节"
                value={chapter}
                onChange={(e) => C(e.target.value)}
              >
                <option value="">全部章节</option>
                {chapters.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            )}
            <input
              placeholder="搜索已掌握卡片"
              value={q}
              onChange={(e) => Q(e.target.value)}
            />
            <div className="flex flex-wrap gap-2 mb-3">
              <button
                disabled={!rows.length}
                onClick={() =>
                  start([rows[Math.floor(Math.random() * rows.length)]], true)
                }
              >
                随机抽查
              </button>
              <button disabled={!rows.length} onClick={() => start(rows, true)}>
                集中复习 · {rows.length}
              </button>
              <button disabled={!rows.length} onClick={() => rejoin(rows)}>
                重新加入 · {rows.length}
              </button>
            </div>
            {rows.slice(0, max).map((r) => (
              <article key={r.item.id}>
                <small>
                  {r.item.subject} / {r.item.chapter} · {r.schedule?.completed}{" "}
                  完成
                </small>
                <p>{r.item.front}</p>
                <button onClick={() => start([r], true)}>抽查</button>{" "}
                <button onClick={() => rejoin([r])}>重新加入计划</button>
              </article>
            ))}
            {rows.length > max && (
              <button onClick={() => N(max + 20)}>查看更多</button>
            )}
          </>
        )}
      </details>
    </section>
  );
}
