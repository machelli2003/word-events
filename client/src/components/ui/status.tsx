import { STATUS, type Status } from "@/lib/api";
import { cn } from "@/lib/utils";

const TONE: Record<Status, string> = {
  PENDING: "bg-[#fbeecb] text-[#6b4a05]", AWAITING_PAYMENT: "bg-[#dfe8f6] text-[#234a7d]", CONFIRMED: "bg-[#d6ebdd] text-[#17573f]",
  COMPLETED: "bg-[#e6e4dc] text-[#454a47]", CANCELLED: "bg-[#f7dfdb] text-[#8a2a21]",
};
export const StatusBadge = ({ status, className }: { status: Status; className?: string }) => (
  <span className={cn("inline-block rounded-sm px-2 py-0.5 text-sm font-semibold whitespace-nowrap", TONE[status], className)}>{STATUS[status]}</span>
);
export const DemoTag = () => <span className="inline-block rounded-sm border border-bronze/40 px-1.5 text-xs font-semibold text-bronze">Demo</span>;
