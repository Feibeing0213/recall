import { useEffect, useState } from "react";
import { version } from "../package.json";

let pending: ServiceWorker | undefined;
const event = "recall-update";
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js", { scope: "./", updateViaCache: "none" })
    .then((reg) => {
      const inspect = () => {
        if (reg.waiting && navigator.serviceWorker.controller) {
          pending = reg.waiting;
          window.dispatchEvent(new Event(event));
        }
      };
      const track = () =>
        reg.installing?.addEventListener("statechange", inspect);
      reg.addEventListener("updatefound", track);
      track();
      inspect();
      const check = () => {
        if (document.visibilityState === "visible" && navigator.onLine)
          reg.update().catch(() => {});
      };
      document.addEventListener("visibilitychange", check);
      window.addEventListener("online", check);
      setInterval(check, 3600000);
    })
    .catch(() => {
      if (navigator.onLine) console.warn("离线服务注册失败，请检查设置页状态");
    });
}
export function Update({ settings }: { settings: boolean }) {
  const [worker, setWorker] = useState(pending);
  useEffect(() => {
    const refresh = () => setWorker(pending);
    refresh();
    window.addEventListener(event, refresh);
    return () => window.removeEventListener(event, refresh);
  }, []);
  return (
    <>
      {settings && <small>Recall v{version}</small>}
      {worker && (
        <section role="status">
          新版已就绪。请先保存其他窗口的更改。
          <button
            onClick={() => {
              if (
                worker.state === "redundant" ||
                worker.state === "activated"
              ) {
                location.reload();
                return;
              }
              navigator.serviceWorker.addEventListener(
                "controllerchange",
                () => location.reload(),
                { once: true },
              );
              worker.postMessage("activate");
            }}
          >
            更新并重载
          </button>
        </section>
      )}
    </>
  );
}
