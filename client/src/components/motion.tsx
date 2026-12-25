import { useEffect, useRef, useState } from "react";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Brings anything marked "reveal" into view as it is scrolled to, one after another within a group. */
export function useReveal() {
  useEffect(() => {
    if (calm() || !("IntersectionObserver" in window)) return;
    const root = document.documentElement;
    root.classList.add("motion");
    const seen = new WeakSet<Element>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting || e.boundingClientRect.bottom < 0) { e.target.classList.add("in"); io.unobserve(e.target); }
    }, { rootMargin: "0px 0px -8% 0px" });
    const scan = () => {
      for (const el of document.querySelectorAll<HTMLElement>(".reveal:not(.in)")) {
        if (seen.has(el)) continue;
        seen.add(el);
        const group = [...(el.parentElement?.children ?? [])].filter((c) => c.classList.contains("reveal"));
        el.style.setProperty("--wait", `${(group.indexOf(el) % 6) * 90}ms`);
        io.observe(el);
      }
    };
    scan();
    const watch = new MutationObserver(scan);
    watch.observe(document.body, { childList: true, subtree: true });
    return () => { watch.disconnect(); io.disconnect(); root.classList.remove("motion"); };
  }, []);
}

/** Headline words rise into place one by one. Screen readers get the sentence whole. */
export const RisingWords = ({ text }: { text: string }) => (
  <>
    <span className="sr-only">{text}</span>
    <span aria-hidden>{text.split(" ").map((w, i) => <span key={i}><span className="inline-block overflow-hidden pb-[0.14em] align-bottom"><span className="rise-word inline-block" style={{ animationDelay: `${250 + i * 110}ms` }}>{w}</span></span>{" "}</span>)}</span>
  </>
);

/** Counts up to a number the first time it is seen. */
export function CountUp({ to, format = String }: { to: number; format?: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [n, setN] = useState(() => (calm() ? to : 0));
  useEffect(() => {
    if (calm() || !ref.current) return setN(to);
    let frame = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / 1400);
        setN(Math.round(to * (1 - (1 - t) ** 3)));
        if (t < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    });
    io.observe(ref.current);
    return () => { io.disconnect(); cancelAnimationFrame(frame); };
  }, [to]);
  return <span ref={ref}><span className="sr-only">{format(to)}</span><span aria-hidden>{format(n)}</span></span>;
}

/** A tick that draws itself, with a brief fall of gold when a booking has just been made. */
export function BookingTick({ celebrate }: { celebrate: boolean }) {
  return (
    <span className="relative inline-block" aria-hidden>
      <svg viewBox="0 0 52 52" className="size-14" fill="none" stroke="currentColor" strokeWidth="2.5"><circle className="draw" cx="26" cy="26" r="23" pathLength={1} /><path className="draw draw-late" d="M16 27l7 7 14-15" pathLength={1} /></svg>
      {celebrate && !calm() && <span className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0">{Array.from({ length: 36 }, (_, i) => <i key={i} className="confetti" style={{ left: `${(i * 37 + 11) % 100}%`, animationDelay: `${(i * 53) % 900}ms`, animationDuration: `${2400 + ((i * 71) % 1400)}ms`, background: ["#c9a86a", "#f8f5ef", "#86662f"][i % 3] }} />)}</span>}
    </span>
  );
}
