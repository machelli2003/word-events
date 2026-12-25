import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Dialog({ open, onOpenChange, title, description, children, wide }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: ReactNode; wide?: boolean }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="animate-fade fixed inset-0 z-50 bg-charcoal-deep/60" />
        <D.Content {...(description ? {} : { "aria-describedby": undefined })} className={cn("animate-fade fixed inset-x-3 top-1/2 z-50 mx-auto max-h-[92dvh] -translate-y-1/2 overflow-y-auto rounded-md bg-paper p-5 shadow-lift sm:p-7", wide ? "max-w-3xl" : "max-w-lg")}>
          <D.Title className="display pr-10 text-2xl text-charcoal">{title}</D.Title>
          {description && <D.Description className="mt-1.5 text-taupe">{description}</D.Description>}
          <div className="mt-5">{children}</div>
          <D.Close className="absolute top-4 right-4 grid size-10 place-items-center rounded-sm hover:bg-charcoal/8" aria-label="Close"><X className="size-5" /></D.Close>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
