import { cloneElement, useId, type InputHTMLAttributes, type ReactElement, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const base = "w-full rounded-sm border border-[#8b908a] bg-paper px-3 text-base text-ink transition-colors placeholder:text-taupe/75 hover:border-charcoal focus:border-bronze focus:outline-2 focus:outline-offset-0 focus:outline-bronze/40 aria-invalid:border-danger disabled:bg-line/40 sm:text-[0.95rem]";
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input className={cn(base, "h-11", className)} {...p} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className={cn(base, "min-h-24 py-2.5", className)} {...p} />;
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select className={cn(base, "h-11 pr-8", className)} {...p} />;

export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; children: ReactElement<any>; className?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{label}</label>
      {cloneElement(children, { id, "aria-invalid": error ? true : undefined, "aria-describedby": error || hint ? `${id}-note` : undefined })}
      {(error || hint) && <p id={`${id}-note`} className={cn("mt-1.5 text-sm", error ? "font-medium text-danger" : "text-taupe")}>{error ?? hint}</p>}
    </div>
  );
}
