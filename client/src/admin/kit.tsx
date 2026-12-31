import { useMutation, useQuery } from "@tanstack/react-query";
import { createContext, useContext, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { api, ApiError, queryClient, type Me, type Role } from "@/lib/api";
import { cn } from "@/lib/utils";

export const ROLE: Record<Role, string> = { SUPER_ADMIN: "Super Admin", MANAGER: "Manager", RECEPTIONIST: "Receptionist", ACCOUNTANT: "Accountant", STAFF: "Staff" };
export const MeContext = createContext<Me | null>(null);
export const useMe = () => useContext(MeContext)!;
/** Hides what a role cannot use. The server makes the real decision on every request. */
export const useCan = () => { const me = useMe(); return (p: string) => me.permissions.includes(p); };

export const useAdmin = <T,>(path: string, enabled = true) => useQuery({ queryKey: ["admin", path], queryFn: () => api<T>(`/admin${path}`), enabled, placeholderData: (p) => p });

/** Runs a change, refreshes every admin screen, and reports what happened. */
export function useSave<V = void>(fn: (v: V) => Promise<any>, done: string | ((r: any, v: V) => string), after?: (r: any, v: V) => void) {
  const [fields, setFields] = useState<Record<string, string>>({});
  const m = useMutation<any, ApiError, V>({
    mutationFn: fn,
    onMutate: () => setFields({}),
    onSuccess: (r, v) => {
      void queryClient.invalidateQueries({ queryKey: ["admin"] });
      void queryClient.invalidateQueries({ queryKey: ["site"] });
      void queryClient.invalidateQueries({ queryKey: ["availability"] });
      toast.success(typeof done === "string" ? done : done(r, v));
      after?.(r, v);
    },
    onError: (e) => { setFields(e.fields); toast.error(e.message); },
  });
  return { ...m, fields };
}

export function Page({ title, actions, children, sub }: { title: string; sub?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  document.title = `${title} | The Word Events Centre admin`;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3"><div><h1 className="display text-3xl text-charcoal">{title}</h1>{sub && <p className="mt-1 text-taupe">{sub}</p>}</div><div className="flex flex-wrap gap-2">{actions}</div></div>
      {children}
    </>
  );
}

export const Panel = ({ title, children, className, actions, flush }: { title?: string; children: ReactNode; className?: string; actions?: ReactNode; flush?: boolean }) => (
  <section className={cn("min-w-0 rounded-md border bg-white", className)}>
    {title && <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3"><h2 className="font-semibold">{title}</h2>{actions}</div>}
    <div className={cn(!flush && "px-5 pb-5", !title && !flush && "pt-5")}>{children}</div>
  </section>
);

export function Load({ q, children, rows = 6 }: { q: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown }; children: ReactNode; rows?: number }) {
  if (q.isPending) return <div className="space-y-3 rounded-md border bg-white p-5" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <div key={i} className="h-6 animate-pulse rounded-sm bg-line/50" />)}</div>;
  if (q.isError) return <div className="rounded-md border bg-white p-10 text-center"><p>{(q.error as Error).message}</p><Button className="mt-4" variant="outline" onClick={() => void q.refetch()}>Try again</Button></div>;
  return <>{children}</>;
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="px-5 py-10 text-center text-taupe">{children}</p>;

export type Col<T> = { head: string; cell: (r: T) => ReactNode; right?: boolean; className?: string };
export function Table<T extends { id?: number | string }>({ cols, rows, onRow, empty, foot }: { cols: Col<T>[]; rows: T[]; onRow?: (r: T) => void; empty: ReactNode; foot?: ReactNode }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Table">
      <table className="w-full text-left text-[0.95rem]">
        <thead><tr className="border-y bg-ivory/60 text-sm">{cols.map((c, i) => <th key={i} scope="col" className={cn("px-3 py-2.5 font-semibold whitespace-nowrap first:pl-5 last:pr-5", c.right && "text-right")}>{c.head || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
        <tbody>{rows.map((r, k) => <tr key={r.id ?? k} onClick={onRow && ((e) => { if (!(e.target as HTMLElement).closest("a,button,input,label")) onRow(r); })} className={cn("border-b last:border-0", onRow && "cursor-pointer hover:bg-cream/40")}>{cols.map((c, i) => <td key={i} className={cn("px-3 py-3 align-top first:pl-5 last:pr-5", c.right && "tnum text-right whitespace-nowrap", c.className)}>{c.cell(r)}</td>)}</tr>)}</tbody>
        {foot}
      </table>
    </div>
  );
}

export function Confirm({ open, onClose, title, text, action, onConfirm, busy, children }: { open: boolean; onClose: () => void; title: string; text: string; action: string; onConfirm: () => void; busy?: boolean; children?: ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title={title} description={text}>
      {children}
      <div className="mt-6 flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Go back</Button><Button variant="danger" busy={busy} onClick={onConfirm}>{action}</Button></div>
    </Dialog>
  );
}
export const FormEnd = ({ onCancel, busy, label }: { onCancel: () => void; busy?: boolean; label: string }) => (
  <div className="mt-6 flex justify-end gap-2 border-t pt-5"><Button variant="ghost" onClick={onCancel}>Cancel</Button><Button type="submit" busy={busy}>{label}</Button></div>
);

export const Tabs = ({ tabs, value, onChange }: { tabs: Record<string, string>; value: string; onChange: (k: string) => void }) => (
  <div className="mb-5 flex flex-wrap gap-2" role="group">{Object.entries(tabs).map(([k, v]) => <button key={k} aria-pressed={value === k} onClick={() => onChange(k)} className={cn("h-10 rounded-sm border px-4 text-[0.95rem] font-medium", value === k ? "border-charcoal bg-charcoal text-ivory" : "bg-white hover:border-charcoal")}>{v}</button>)}</div>
);
