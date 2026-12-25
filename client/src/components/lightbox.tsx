import * as D from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useCallback, useEffect, useRef } from "react";

export type Shot = { url: string; caption: string };
export function Lightbox({ shots, index, onChange }: { shots: Shot[]; index: number | null; onChange: (i: number | null) => void }) {
  const open = index !== null && !!shots[index];
  const go = useCallback((d: number) => index !== null && onChange((index + d + shots.length) % shots.length), [index, shots.length, onChange]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [open, go]);
  const x = useRef(0);
  const shot = open ? shots[index!]! : null;
  const arrow = "absolute top-1/2 z-10 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-charcoal-deep/75 text-ivory hover:bg-bronze";
  return (
    <D.Root open={open} onOpenChange={(o) => !o && onChange(null)}>
      <D.Portal>
        <D.Overlay className="animate-fade fixed inset-0 z-50 bg-charcoal-deep/95" />
        <D.Content aria-describedby={undefined} className="on-dark fixed inset-0 z-50 flex flex-col text-ivory outline-none"
          onTouchStart={(e) => { x.current = e.touches[0]!.clientX; }} onTouchEnd={(e) => { const d = e.changedTouches[0]!.clientX - x.current; if (Math.abs(d) > 50) go(d < 0 ? 1 : -1); }}>
          <div className="flex items-center justify-between gap-4 p-3 pl-5">
            <span className="tnum text-sm text-ivory/80">{open && `${index! + 1} of ${shots.length}`}</span>
            <D.Close className="grid size-11 place-items-center rounded-sm hover:bg-ivory/10" aria-label="Close photo"><X /></D.Close>
          </div>
          <div className="relative min-h-0 flex-1 px-3 sm:px-20">
            {shot && <img key={shot.url} src={shot.url} alt={shot.caption} className="size-full object-contain" />}
            {shots.length > 1 && (
              <>
                <button className={`${arrow} left-3`} onClick={() => go(-1)} aria-label="Previous photo"><ChevronLeft /></button>
                <button className={`${arrow} right-3`} onClick={() => go(1)} aria-label="Next photo"><ChevronRight /></button>
              </>
            )}
          </div>
          <D.Title className="p-5 text-center font-sans text-base font-normal">{shot?.caption}</D.Title>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
