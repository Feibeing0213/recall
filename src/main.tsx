import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Layers,
  LibraryBig,
  ChartNoAxesColumn,
  Settings,
  Flame,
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
  category,
  hint,
  rate,
  undo,
  day,
  types,
  type Data,
  type Row,
  type Grade,
} from "./core";
import { Library } from "./library";
import { Completed, Practice, Stats, Prefs } from "./more";
import { Picture, Rich } from "./rich";
import { Update } from "./update";
import "./style.css";
const titles = ["今日复习", "知识库", "学习统计", "设置"];
const labels = ["忘记", "模糊", "记得"];
function App({ initial }: { initial: Data }) {
  let [d, D] = useState(initial),
    [tab, B] = useState(0),
    [n, N] = useState(0),
    [now, Tick] = useState(Date.now),
    [session, R] = useState<{
      ids: string[];
      practice: boolean;
      index: number;
      learning: boolean;
      previous?: {
        snapshot: ReturnType<typeof rate>;
        ids: string[];
        index: number;
      };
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
    let timer: number;
    const refresh = () => {
      clearTimeout(timer);
      const current = new Date();
      Tick(+current);
      const midnight = new Date(current);
      midnight.setHours(24, 0, 0, 0);
      timer = window.setTimeout(refresh, +midnight - +current + 50);
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  document.documentElement.dataset.theme = d.prefs.theme;
  document.documentElement.style.setProperty("--font", d.prefs.size + "px");
  let { queue, fresh, learned, reviewed, today } = plan(d, now);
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
    R({
      ids: rows.map((r) => r.item.id),
      practice,
      learning: !practice && !rows[0].schedule,
      index: 0,
    });
    H(0);
    scrollTo(0, 0);
  }
  if (session) {
    let { ids, index, practice, previous, learning } = session,
      r = d.rows.find((r) => r.item.id === ids[0]),
      i = r?.item;
    const completed = practice ? index : learning ? learned : reviewed;
    const total = practice
      ? index + ids.length
      : completed + (learning ? fresh : queue).length;
    return (
      <main className="study">
        <header>
          <button aria-label="退出" onClick={() => R(undefined)}>
            <X />
          </button>
          {practice ? "强化练习" : learning ? "首次学习" : "复习巩固"} ·{" "}
          {Math.min(completed + 1, total)} / {total}
          <button
            disabled={!previous}
            onClick={async () => {
              if (
                previous &&
                (await commit((x) => undo(x, previous.snapshot)))
              ) {
                R({
                  ...session,
                  index: previous.index,
                  ids: previous.ids,
                  previous: undefined,
                });
                H(0);
              }
            }}
          >
            <Undo2 size={20} />
            撤销
          </button>
        </header>
        <progress value={completed} max={total || 1} />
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
                {!practice &&
                  r?.schedule?.rolling &&
                  (r.schedule.rolling <= today
                    ? " · 长期第 " + r.schedule.stage + " 阶段"
                    : " · 次日强化")}
                {!practice &&
                  r?.schedule?.worst &&
                  " · 本轮已有" + (r.schedule.worst === 1 ? "忘记" : "模糊")}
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
                <div className="grid grid-cols-3 gap-2">
                  {labels.map((v, j) => {
                    const grade = (j + 1) as Grade;
                    return (
                      <button
                        key={v}
                        onClick={async () => {
                          let snapshot!: ReturnType<typeof rate>;
                          if (
                            await commit((x) => {
                              snapshot = rate(
                                x,
                                i.id,
                                grade,
                                Date.now(),
                                practice,
                              );
                            })
                          ) {
                            const retry = !practice && !learning && grade !== 3;
                            const next = ids.slice(1);
                            if (retry) next.push(i.id);
                            R({
                              ...session,
                              ids: next,
                              index: index + (retry ? 0 : 1),
                              previous: { snapshot, ids, index },
                            });
                            H(0);
                            Tick(Date.now());
                            scrollTo(0, 0);
                          }
                        }}
                      >
                        {v}
                        <small>
                          {practice
                            ? "独立练习"
                            : hint(r?.schedule, grade, now, d.prefs.intervals)}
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
              {learning ? "已学习" : "已复习"} {index} 张
              {practice ? " · 未改变复习计划" : ""}
            </p>
            {!practice && learning && fresh.length > 0 && (
              <button
                className="primary"
                onClick={() => start(fresh.slice(0, n || undefined))}
              >
                继续学习
              </button>
            )}
            {!practice && learning && !fresh.length && queue.length > 0 && (
              <>
                <p>首次学习已完成，还有 {queue.length} 张待巩固。</p>
                <button className="primary" onClick={() => start(queue)}>
                  开始复习
                </button>
              </>
            )}
            <button onClick={() => R(undefined)}>返回</button>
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
      <div className="flex items-center justify-between">
        <h1>{titles[tab]}</h1>
        {tab === 0 && (
          <span className="flex items-center gap-1">
            <Flame size={17} />
            连续学习 {streak} 天
          </span>
        )}
      </div>
      {(tab === 0 || tab === 3) && <Update settings={tab === 3} />}
      {tab === 0 && (
        <>
          <div className="dashboard">
            <div className="hero">
              <div className="land" />
              <div className="relative">
                今日待学习
                <div className="my-3">
                  <b>{fresh.length}</b> 张待学
                </div>
                <div>
                  计划新卡 {fresh.length + learned} 张　已学习 {learned} 张
                </div>
                <progress
                  className="mt-2 mb-4"
                  value={learned}
                  max={learned + fresh.length || 1}
                />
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
                  disabled={!fresh.length}
                  onClick={() => start(fresh.slice(0, n || undefined))}
                >
                  {fresh.length
                    ? learned
                      ? "继续学习"
                      : "开始学习"
                    : d.rows.length
                      ? "今日学习已完成"
                      : "请先添加闪卡"}{" "}
                  <ArrowRight size={20} />
                </button>
              </div>
            </div>
            <section className="reviewPanel">
              <h2>今日待复习</h2>
              <div className="flex items-center justify-between">
                <span>
                  剩余{" "}
                  <span className="text-2xl font-semibold">{queue.length}</span>{" "}
                  张
                </span>
                已完成 {reviewed} / {reviewed + queue.length}
              </div>
              <progress
                className="my-3"
                value={reviewed}
                max={reviewed + queue.length || 1}
              />
              <div className="grid grid-cols-2 gap-2 my-3">
                {["今日巩固", "昨日强化", "长期复习", "逾期复习"].map(
                  (label) => (
                    <div key={label}>
                      {label}{" "}
                      <span className="ml-1 font-semibold">
                        {
                          queue.filter(
                            (r) => category(r.schedule!, today) === label,
                          ).length
                        }
                      </span>
                    </div>
                  ),
                )}
              </div>
              <button
                className="primary w-full"
                disabled={!queue.length}
                onClick={() => start(queue)}
              >
                {!queue.length
                  ? "暂无待复习"
                  : reviewed ||
                      queue.some((r) => r.schedule?.lastReview === today)
                    ? "继续复习"
                    : "开始复习"}{" "}
                <ArrowRight size={18} />
              </button>
            </section>
          </div>
          <section>
            <h2>课程进度</h2>
            {d.groups.map(({ subject }, j) => {
              let newRows = fresh.filter((r) => r.item.subject === subject),
                rows = queue.filter((r) => r.item.subject === subject),
                total = d.rows.filter((r) => r.item.subject === subject),
                learned = total.filter((r) => r.schedule).length;
              return (
                <article key={subject} className="flex items-center gap-3">
                  <div className="badge">{j % 2 ? <Sprout /> : <Dna />}</div>
                  <div className="flex-1">
                    {subject}
                    <small>
                      已学 {learned} / {total.length} 张 · 待学 {newRows.length}
                    </small>
                    <progress value={learned} max={total.length || 1} />
                  </div>
                  <button
                    className="plain"
                    disabled={!rows.length && !newRows.length}
                    onClick={() => start(newRows.length ? newRows : rows)}
                  >
                    {newRows.length ? "学习" : rows.length + " 待复习"}{" "}
                    <ChevronRight size={16} />
                  </button>
                </article>
              );
            })}
          </section>
          <Practice d={d} start={start} />
          <Completed d={d} commit={commit} start={start} />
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
