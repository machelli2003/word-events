import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import type { ButtonHTMLAttributes, Ref } from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "btn inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-sm font-semibold transition-colors duration-200 disabled:opacity-50 [&_svg]:size-[1.1em] [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-charcoal text-ivory hover:bg-champagne hover:text-charcoal",
        gold: "sheen bg-champagne text-charcoal-deep hover:bg-ivory",
        outline: "border border-charcoal/35 text-charcoal hover:border-charcoal hover:bg-charcoal/5",
        light: "border border-ivory/45 text-ivory hover:border-ivory hover:bg-ivory/10",
        ghost: "text-charcoal hover:bg-charcoal/8",
        danger: "bg-danger text-white hover:bg-[#872a22]",
        dangerGhost: "text-danger hover:bg-danger/8",
      },
      size: { sm: "h-9 px-3 text-sm", md: "h-11 px-5 text-[0.95rem]", lg: "h-13 px-7 text-base", icon: "size-10" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type Props = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants> & { asChild?: boolean; busy?: boolean; ref?: Ref<HTMLButtonElement> };
export function Button({ className, variant, size, asChild, busy, children, disabled, type = "button", ...props }: Props) {
  if (asChild) return <Slot className={cn(buttonVariants({ variant, size }), className)} {...(props as any)}>{children}</Slot>;
  return (
    <button type={type} className={cn(buttonVariants({ variant, size }), className)} disabled={disabled || busy} aria-busy={busy || undefined} {...props}>
      {busy && <LoaderCircle className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
