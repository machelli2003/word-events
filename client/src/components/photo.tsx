import { ImageOff } from "lucide-react";
import { useState, type ImgHTMLAttributes } from "react";
import { cn, sized } from "@/lib/utils";

/** Keeps the layout steady while loading and says so plainly if a file is missing. */
export function Photo({ src, alt, className, eager, ...rest }: ImgHTMLAttributes<HTMLImageElement> & { eager?: boolean }) {
  const [failed, setFailed] = useState<string>();
  if (!src || failed === src) {
    return (
      <div role="img" aria-label={alt} className={cn("grid place-items-center bg-cream text-bronze", className)}>
        <span className="flex items-center gap-2 p-4 text-sm"><ImageOff className="size-4" aria-hidden /> Photo coming soon</span>
      </div>
    );
  }
  return <img src={sized(src)} alt={alt ?? ""} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : undefined} decoding="async" onError={() => setFailed(src)} className={cn("bg-cream object-cover", className)} {...rest} />;
}
