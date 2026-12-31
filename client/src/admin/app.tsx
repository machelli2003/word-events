import * as D from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Building2, CalendarDays, ClipboardList, ExternalLink, Images, KeyRound, LayoutDashboard, ListChecks, LogOut, Mail, Menu, MessageSquareQuote, Send, Settings, Sparkles, UserCog, Users, Wallet, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { toast, Toaster } from "sonner";
import { Logo } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { ApiError, changePassword, queryClient, restore, signIn, signOut as endSession, type Me } from "@/lib/api";
import { cn } from "@/lib/utils";
import { BookingDetail, Bookings } from "./bookings";
import Calendar from "./calendar";
import Dashboard from "./dashboard";
import Halls from "./halls";
import { FormEnd, MeContext, ROLE } from "./kit";
import { Customers, CustomerDetail, Enquiries, Expenses, GalleryAdmin, Messages, Reviews, Services, Staff } from "./manage";
import Operations from "./operations";
import Reports from "./reports";
import SettingsPage from "./settings";

const LINKS: [string, string, any, string][] = [
  ["dashboard", "Dashboard", LayoutDashboard, "dashboard.view"], ["bookings", "Bookings", ClipboardList, "bookings.view"], ["calendar", "Calendar", CalendarDays, "calendar.view"], ["operations", "Event prep", ListChecks, "operations.view"],
  ["enquiries", "Enquiries", Mail, "enquiries.manage"], ["customers", "Customers", Users, "customers.view"], ["halls", "Halls", Building2, "halls.view"], ["services", "Extras and packages", Sparkles, "services.view"],
  ["gallery", "Gallery", Images, "content.manage"], ["reviews", "Guest reviews", MessageSquareQuote, "content.manage"], ["expenses", "Income and expenses", Wallet, "expenses.manage"], ["reports", "Reports", BarChart3, "reports.view"], ["messages", "Messages sent", Send, "bookings.manage"], ["staff", "Staff", UserCog, "staff.manage"], ["settings", "Settings", Settings, "settings.manage"],
];

export default function Admin() {
  const me = useQuery({ queryKey: ["me"], queryFn: restore, staleTime: Infinity });
  if (me.isPending) return <div className="min-h-dvh bg-ivory" />;
  if (me.isError) return <div className="grid min-h-dvh place-items-center text-center"><div><p>{me.error.message}</p><Button className="mt-4" onClick={() => void me.refetch()}>Try again</Button></div></div>;
  return (
    <>
      <Toaster position="top-right" richColors closeButton toastOptions={{ style: { fontFamily: "inherit" } }} />
      <Routes>
        <Route path="login" element={me.data ? <Navigate to="/admin" replace /> : <Login />} />
        <Route path="*" element={me.data ? <MeContext value={me.data}><Shell me={me.data} /></MeContext> : <ToLogin />} />
      </Routes>
    </>
  );
}
function ToLogin() {
  const { pathname } = useLocation();
  return <Navigate to="/admin/login" replace state={{ from: pathname }} />;
}

function Login() {
  const [f, setF] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const go = useNavigate();
  const from = (useLocation().state as any)?.from;
  useEffect(() => { document.title = "Staff sign in | The Word Events Centre"; }, []);
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="relative hidden lg:block"><img src="/images/word-events-centre/gallery/striped-block.jpg" alt="The striped front block of the centre" className="absolute inset-0 size-full object-cover" /></div>
      <div className="grid place-items-center p-6">
        <form className="w-full max-w-sm" onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setError("");
          try { const me = await signIn(f); queryClient.removeQueries({ queryKey: ["admin"] }); queryClient.setQueryData(["me"], me); go(from ?? "/admin", { replace: true }); }
          catch (err) { setError((err as Error).message); setBusy(false); }
        }}>
          <Logo className="h-28" />
          <h1 className="display mt-6 text-3xl text-charcoal">Staff sign in</h1>
          <div className="mt-6 space-y-5">
            <Field label="Email"><Input type="email" autoComplete="username" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <Field label="Password"><Input type="password" autoComplete="current-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
            {error && <p role="alert" className="font-medium text-danger">{error}</p>}
            <Button type="submit" size="lg" className="w-full" busy={busy}>Sign in</Button>
            <p className="text-center"><Link to="/" className="link">Back to the website</Link></p>
          </div>
        </form>
      </div>
    </div>
  );
}

function Shell({ me }: { me: Me }) {
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState(false);
  const { pathname } = useLocation();
  const go = useNavigate();
  useEffect(() => setOpen(false), [pathname]);
  const can = (p: string) => me.permissions.includes(p);
  const links = LINKS.filter(([, , , p]) => can(p));
  const signOut = async () => { await endSession(); queryClient.removeQueries({ queryKey: ["admin"] }); queryClient.setQueryData(["me"], null); go("/admin/login", { replace: true }); };
  const nav = (
    <div className="on-dark flex h-full flex-col overflow-y-auto bg-charcoal-deep text-ivory">
      <div className="flex items-center gap-3 p-4"><Logo className="h-14 rounded-sm" /><p className="leading-tight font-semibold">The Word<br />Events Centre</p></div>
      <nav aria-label="Admin" className="flex-1 space-y-0.5 px-2 py-2">{links.map(([to, label, I]) => <NavLink key={to} to={`/admin/${to}`} className={({ isActive }) => cn("flex items-center gap-3 rounded-sm px-3 py-2.5 text-[0.95rem]", isActive ? "bg-champagne font-semibold text-charcoal-deep" : "text-ivory/85 hover:bg-ivory/10")}><I className="size-[1.15rem]" strokeWidth={1.8} aria-hidden /> {label}</NavLink>)}</nav>
      <div className="border-t border-ivory/15 p-2 text-[0.95rem]">
        <p className="px-3 py-2"><span className="block font-semibold">{me.name}</span><span className="text-sm text-ivory/70">{ROLE[me.role]}</span></p>
        {[[KeyRound, "Change password", () => setPw(true)], [LogOut, "Sign out", signOut]].map(([I, label, fn]: any) => <button key={label} onClick={fn} className="flex w-full items-center gap-3 rounded-sm px-3 py-2 text-ivory/85 hover:bg-ivory/10"><I className="size-[1.15rem]" strokeWidth={1.8} aria-hidden /> {label}</button>)}
      </div>
    </div>
  );
  const page = (perm: string, el: React.ReactNode) => (can(perm) ? el : <NoAccess />);
  return (
    <div className="min-h-dvh bg-[#f6f5f0] lg:pl-64">
      <aside className="fixed inset-y-0 left-0 hidden w-64 lg:block print:hidden">{nav}</aside>
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-white px-4 sm:px-6 print:hidden">
        <D.Root open={open} onOpenChange={setOpen}>
          <D.Trigger className="-ml-2 grid size-10 place-items-center rounded-sm hover:bg-charcoal/8 lg:hidden" aria-label="Open menu"><Menu /></D.Trigger>
          <D.Portal><D.Overlay className="animate-fade fixed inset-0 z-50 bg-charcoal-deep/60" /><D.Content aria-describedby={undefined} className="animate-fade fixed inset-y-0 left-0 z-50 w-72"><D.Title className="sr-only">Admin menu</D.Title>{nav}<D.Close aria-label="Close menu" className="absolute top-3 right-3 grid size-10 place-items-center text-ivory"><X /></D.Close></D.Content></D.Portal>
        </D.Root>
        <a href="/" target="_blank" className="ml-auto flex shrink-0 items-center gap-2 text-[0.95rem] font-medium text-bronze hover:underline">View website <ExternalLink className="size-4" aria-hidden /></a>
      </header>
      <main className="mx-auto max-w-[90rem] p-4 sm:p-6 lg:p-8">
        <Routes>
          <Route index element={<Navigate to={links[0]![0]} replace />} />
          <Route path="dashboard" element={page("dashboard.view", <Dashboard />)} />
          <Route path="bookings" element={page("bookings.view", <Bookings />)} />
          <Route path="bookings/:id" element={page("bookings.view", <BookingDetail />)} />
          <Route path="calendar" element={page("calendar.view", <Calendar />)} />
          <Route path="operations" element={page("operations.view", <Operations />)} />
          <Route path="reviews" element={page("content.manage", <Reviews />)} />
          <Route path="messages" element={page("bookings.manage", <Messages />)} />
          <Route path="enquiries" element={page("enquiries.manage", <Enquiries />)} />
          <Route path="customers" element={page("customers.view", <Customers />)} />
          <Route path="customers/:id" element={page("customers.view", <CustomerDetail />)} />
          <Route path="halls" element={page("halls.view", <Halls />)} />
          <Route path="services" element={page("services.view", <Services />)} />
          <Route path="gallery" element={page("content.manage", <GalleryAdmin />)} />
          <Route path="expenses" element={page("expenses.manage", <Expenses />)} />
          <Route path="reports" element={page("reports.view", <Reports />)} />
          <Route path="staff" element={page("staff.manage", <Staff />)} />
          <Route path="settings" element={page("settings.manage", <SettingsPage />)} />
          <Route path="*" element={<div className="py-20 text-center"><h1 className="display text-3xl text-charcoal">That page does not exist</h1><Link className="link mt-3 inline-block" to="/admin">Go back</Link></div>} />
        </Routes>
      </main>
      <Dialog open={pw} onOpenChange={setPw} title="Change your password"><PasswordForm onDone={() => setPw(false)} /></Dialog>
    </div>
  );
}
const NoAccess = () => <div className="py-20 text-center"><h1 className="display text-3xl text-charcoal">Your role does not include this area</h1><p className="mt-2 text-taupe">Ask a Super Admin if you need it.</p></div>;

function PasswordForm({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ current: "", next: "" });
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  return (
    <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await changePassword(f); toast.success("Password changed"); onDone(); } catch (x) { setErr((x as ApiError).fields); toast.error((x as Error).message); setBusy(false); } }}>
      <Field label="Current password" error={err.current}><Input type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} /></Field>
      <Field label="New password" hint="At least 10 characters." error={err.next}><Input type="password" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} /></Field>
      <FormEnd onCancel={onDone} busy={busy} label="Change password" />
    </form>
  );
}
