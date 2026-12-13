import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Layers,
  LibraryBig,
  ChartNoAxesColumn,
  Settings,
  Flame,
  CheckCheck,
  Sparkles,
  ArrowRight,
  Dna,
  Sprout,
  ChevronRight,
  Undo2,
  X,
  CalendarDays,
} from "lucide-react";
import { load, save } from "./db";
import {
  plan,
  options,
  rate,
  undo,
  day,
  types,
  type Data,
  type Row,
  type Grade,
} from "./core";
import { Library } from "./library";
import { Practice, Stats, Prefs } from "./more";
import { Picture, Rich } from "./rich";
import { Update } from "./update";
import "./style.css";
const titles = ["今日复习", "知识库", "学习统计", "设置"];
const labels = ["忘记", "困难", "记得", "简单"];
function App({ initial }: { initial: Data }) {
  let [d, D] = useState(initial),
    [tab, B] = useState(0),
    [n, N] = useState(0),
    [now, Tick] = useState(Date.now),
    [session, R] = useState<{
      ids: string[];
      practice: boolean;
      index: number;
      previous?: Row["card"];
    }>(),
    [flip, H] = useState(0);
  const lock = useRef(false);
  async function commit(fn: (d: Data) => void) {
    if (lock.current) return false;
    lock.current = true;
    try {
      let x = structuredClone(d);
      fn(x);
      await save(x);
      D(x);
      return true;
    } catch (e) {
      alert("保存失败，原数据未改动。" + e);
      return false;
    } finally {
      lock.current = false;
    }
  }
  useEffect(() => {
    const timer = setInterval(() => Tick(Date.now()), 10000);
    return () => clearInterval(timer);
  }, []);
  document.documentElement.dataset.theme = d.prefs.theme;
  document.documentElement.style.setProperty("--font", d.prefs.size + "px");
  let { queue, done } = plan(d, now);
  let streak = 0,
    days = new Set(d.logs.map((l) => day(l.time))),
    date = new Date(now);
  if (!days.has(day(now))) date.setDate(date.getDate() - 1);
  while (days.has(day(+date))) {
    streak++;
    date.setDate(date.getDate() - 1);
  }
  function start(rows: Row[], practice = false) {
    if (!rows.length) return alert("暂无可练习卡片");
    R({ ids: rows.map((r) => r.item.id), practice, index: 0 });
    H(0);
    scrollTo(0, 0);
  }
  if (session) {
    let { ids, index, practice, previous } = session,
      r = d.rows.find((r) => r.item.id === ids[index]),
      i = r?.item;
    let opts = r && flip && !practice ? options(r, flip, d.prefs) : null;
    return (
      <main className="study">
        <header>
          <button aria-label="退出" onClick={() => R(undefined)}>
            <X />
          </button>
          {practice ? "强化练习" : "今日复习"} ·{" "}
          {Math.min(index + 1, ids.length)} / {ids.length}
          <button
            disabled={!previous}
            onClick={async () => {
              if (previous && (await commit((x) => undo(x, previous)))) {
                R({ ...session, index: index - 1, previous: undefined });
                H(0);
              }
            }}
          >
            <Undo2 size={20} />
            撤销
          </button>
        </header>
        <progress value={index} max={ids.length} />
        {i ? (
          <>
            <section
              className="flash"
              onClick={() => {
                if (!flip) H(Date.now());
              }}
            >
              <small>
                {i.subject} / {i.chapter}　·　{types[i.type]}
              </small>
              <div className="my-7 font-semibold text-[1.2em]">
                <Rich value={i.front} />
              </div>
              {(flip > 0 || i.type === "image_occlusion") && (
                <Picture item={i} hide={!flip} />
              )}
              {!!flip && (
                <article>
                  <small>答案</small>
                  <Rich value={i.back} />
                  {i.explanation && (
                    <div>
                      <small>解析</small>
                      <Rich value={i.explanation} />
                    </div>
                  )}
                  {i.related && (
                    <div>
                      <small>关联</small>
                      <Rich value={i.related} />
                    </div>
                  )}
                  <small>{i.source}</small>
                </article>
              )}
            </section>
            <footer>
              {flip ? (
                <div className="grid grid-cols-4 gap-2">
                  {labels.map((v, j) => {
                    let grade = (j + 1) as Grade,
                      m = opts
                        ? Math.round((+opts[grade].card.due - flip) / 60000)
                        : 0;
                    return (
                      <button
                        key={v}
                        onClick={async () => {
                          let prev: Row["card"] | undefined;
                          if (
                            await commit((x) => {
                              prev = rate(x, i.id, grade, Date.now(), practice);
                            })
                          ) {
                            R({ ...session, index: index + 1, previous: prev });
                            H(0);
                            Tick(Date.now());
                            scrollTo(0, 0);
                          }
                        }}
                      >
                        {v}
                        <small>
                          {m
                            ? m < 60
                              ? m + " 分钟"
                              : m < 1440
                                ? Math.round(m / 60) + " 小时"
                                : Math.round(m / 1440) + " 天"
                            : ["Again", "Hard", "Good", "Easy"][j]}
                        </small>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <button
                  className="primary w-full"
                  onClick={() => H(Date.now())}
                >
                  显示答案
                </button>
              )}
            </footer>
          </>
        ) : (
          <section>
            <h2>本轮完成</h2>
            <p>
              已复习 {index} 张{practice ? " · 未改变复习计划" : ""}
            </p>
            <button className="primary" onClick={() => R(undefined)}>
              返回
            </button>
          </section>
        )}
      </main>
    );
  }
  return (
    <main>
      <header>
        <strong>
          <Layers /> Recall
        </strong>
        <span className="flex gap-2 items-center">
          <CalendarDays size={16} />
          {new Date(now).toLocaleDateString("zh-CN", {
            month: "long",
            day: "numeric",
            weekday: "short",
          })}
        </span>
      </header>
      <h1>{titles[tab]}</h1>
      {(tab === 0 || tab === 3) && <Update settings={tab === 3} />}
      {tab === 0 && (
        <>
          <div className="dashboard">
            <div className="hero">
              <div className="land" />
              <div className="relative">
                当前待复习
                <div className="my-3">
                  <b>{queue.length}</b>　张
                </div>
                <div className="flex gap-2 mb-4">
                  {[5, 10, 20, 0].map((v) => (
                    <button
                      key={v}
                      className={v === n ? "picked" : ""}
                      onClick={() => N(v)}
                    >
                      {v ? v + " 张" : "全部"}
                    </button>
                  ))}
                </div>
                <button
                  className="go"
                  disabled={!queue.length}
                  onClick={() => start(queue.slice(0, n || undefined))}
                >
                  {queue.length
                    ? "开始复习"
                    : d.rows.length
                      ? "当前已完成"
                      : "请先添加闪卡"}{" "}
                  <ArrowRight size={20} />
                </button>
              </div>
            </div>
            <section className="metrics">
              {[CheckCheck, Sparkles, Flame].map((Icon, j) => (
                <div key={j}>
                  <Icon size={20} />
                  <h2>
                    {
                      [
                        done.length,
                        queue.filter((r) => !r.card.reps).length,
                        streak,
                      ][j]
                    }{" "}
                    <span>{j === 2 ? "天" : "张"}</span>
                  </h2>
                  {["今日已完成", "待学新卡", "连续学习"][j]}
                </div>
              ))}
            </section>
          </div>
          <section>
            <h2>课程进度</h2>
            {d.groups.map(({ subject }, j) => {
              let rows = queue.filter((r) => r.item.subject === subject),
                total = d.rows.filter((r) => r.item.subject === subject),
                learned = total.filter((r) => r.card.reps).length;
              return (
                <article key={subject} className="flex items-center gap-3">
                  <div className="badge">{j % 2 ? <Sprout /> : <Dna />}</div>
                  <div className="flex-1">
                    {subject}
                    <small>
                      已学 {learned} / {total.length} 张
                    </small>
                    <progress value={learned} max={total.length || 1} />
                  </div>
                  <button
                    className="plain"
                    disabled={!rows.length}
                    onClick={() => start(rows)}
                  >
                    {rows.length} 待复习 <ChevronRight size={16} />
                  </button>
                </article>
              );
            })}
          </section>
          <Practice d={d} start={start} />
        </>
      )}
      {tab === 2 && <Stats d={d} />}
      {tab === 3 && <Prefs d={d} commit={commit} />}
      {tab === 1 && <Library d={d} commit={commit} />}
      <nav>
        {[Layers, LibraryBig, ChartNoAxesColumn, Settings].map((Icon, j) => (
          <button
            className={tab === j ? "active" : ""}
            key={j}
            onClick={() => {
              B(j);
              scrollTo(0, 0);
            }}
          >
            <Icon size={22} />
            {titles[j]}
          </button>
        ))}
      </nav>
    </main>
  );
}
const root = createRoot(document.getElementById("root")!);
load()
  .then((initial) => root.render(<App initial={initial} />))
  .catch((e) => root.render("无法打开本地数据库 " + e));
