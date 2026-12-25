import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Info, Printer } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useOutletContext, useParams, useSearchParams } from "react-router-dom";
import { Availability } from "@/components/availability";
import { capacity } from "@/components/hall-bits";
import { PageHead, usePage } from "@/components/layout";
import { BookingTick } from "@/components/motion";
import { Photo } from "@/components/photo";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/status";
import { api, ApiError, EVENT_TYPES, queryClient, type Site, type Status } from "@/lib/api";
import { clock, clockOf, cn, ghs, localPhone, longDate, waLink } from "@/lib/utils";

const STEPS = ["Your event", "Date and time", "Extras", "Your details", "Review"];
type Form = { hall: string; eventType: string; guests: string; date: string; time: string; hours: number; services: number[]; fullName: string; phone: string; email: string; requests: string };
const STEP_OF: Record<string, number> = { hallId: 0, eventType: 0, guestCount: 0, eventDate: 1, startTime: 1, durationHours: 1, serviceIds: 2, specialRequests: 2, fullName: 3, phone: 3, email: 3 };

export function Book() {
  usePage("Book your event");
  const { halls, services, business } = useOutletContext<Site>();
  const [params] = useSearchParams();
  const go = useNavigate();
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const head = useRef<HTMLHeadingElement>(null);
  const [f, setF] = useState<Form>(() => ({
    hall: halls.find((h) => h.slug === params.get("hall"))?.slug ?? "", eventType: EVENT_TYPES.find((t) => t === params.get("event")) ?? "", guests: (params.get("guests") ?? "").replace(/\D/g, "").slice(0, 5),
    date: /^\d{4}-\d{2}-\d{2}$/.test(params.get("date") ?? "") ? params.get("date")! : "", time: "", hours: business.defaultDurationHrs, services: [], fullName: "", phone: "", email: "", requests: "",
  }));
  const set = (patch: Partial<Form>, ...clear: string[]) => { setF((x) => ({ ...x, ...patch })); setErrors((e) => { const n = { ...e }; delete n.form; for (const k of clear) delete n[k]; return n; }); };
  const hall = halls.find((h) => h.slug === f.hall);
  const chosen = services.filter((s) => f.services.includes(s.id));
  const extras = chosen.reduce((n, s) => n + (s.price ?? 0), 0);
  const total = hall ? hall.venuePrice + hall.cleaningFee + extras : 0;

  const month = f.date.slice(0, 7);
  const days = useQuery({ queryKey: ["availability", f.hall, month], enabled: !!hall && !!f.date, staleTime: 5_000, queryFn: () => api<{ days: { date: string; status: string }[] }>(`/public/halls/${f.hall}/availability?month=${month}`) });
  const dateStatus = days.data?.days.find((d) => d.date === f.date)?.status;
  const dateFree = dateStatus === "available";
  const times = useQuery({ queryKey: ["times", f.hall, f.date, f.hours], enabled: !!hall && dateFree, staleTime: 5_000, queryFn: () => api<{ times: { time: string; free: boolean }[] }>(`/public/halls/${f.hall}/times?date=${f.date}&hours=${f.hours}`) });
  const timeFree = !times.data || !f.time || times.data.times.find((t) => t.time === f.time)?.free;

  const check = (s: number) => {
    const e: Record<string, string> = {};
    const n = Number(f.guests);
    if (s === 0) {
      if (!hall) e.hallId = "Choose a hall.";
      if (!f.eventType) e.eventType = "Choose an event type.";
      if (!Number.isInteger(n) || n < 1) e.guestCount = "Enter the number of guests.";
      else if (hall && n > hall.capacityMax) e.guestCount = `${hall.name} holds up to ${hall.capacityMax} guests. Choose a larger hall.`;
    }
    if (s === 1) {
      if (!f.date) e.eventDate = "Choose a date.";
      else if (!dateFree) e.eventDate = days.isPending ? "Still checking that date. Try again in a second." : "That date is taken. Choose a green date.";
      if (!f.time) e.startTime = "Choose a start time.";
      else if (!timeFree) e.startTime = "That time clashes with another event. Choose another.";
    }
    if (s === 3) {
      if (f.fullName.trim().length < 2) e.fullName = "Enter your full name.";
      if (!/^(\+?233|0)\d{9}$|^\+[1-9]\d{7,14}$/.test(f.phone.replace(/[^\d+]/g, ""))) e.phone = "Enter a valid phone number, for example 024 932 3268.";
      if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = "Enter a valid email address.";
    }
    return e;
  };
  const move = (to: number) => { setStep(to); requestAnimationFrame(() => { head.current?.focus({ preventScroll: true }); document.getElementById("booking")?.scrollIntoView({ block: "start" }); }); };
  const next = () => { const e = check(step); setErrors(e); if (!Object.keys(e).length) move(step + 1); };

  const submit = useMutation({
    mutationFn: () => api<{ reference: string; token: string }>("/public/bookings", { method: "POST", body: { hallId: hall!.id, eventType: f.eventType, eventDate: f.date, startTime: f.time, durationHours: f.hours, guestCount: Number(f.guests), fullName: f.fullName, phone: f.phone, email: f.email.trim(), specialRequests: f.requests, serviceIds: f.services } }),
    onSuccess: (r) => { void queryClient.invalidateQueries({ queryKey: ["availability"] }); go(`/booking/${r.reference}#${r.token}`, { state: { fresh: true } }); },
    onError: (err: ApiError) => {
      setErrors({ ...err.fields, form: err.message });
      const at = Object.keys(err.fields).map((k) => STEP_OF[k]).filter((n) => n !== undefined);
      if (at.length) move(Math.min(...at));
      void queryClient.invalidateQueries({ queryKey: ["availability"] });
      void queryClient.invalidateQueries({ queryKey: ["times"] });
    },
  });

  const summary = (
    <dl className="tnum space-y-2.5">
      <Line k="Hall" v={hall?.name} /><Line k="Event" v={f.eventType} /><Line k="Guests" v={f.guests} />
      <Line k="Date" v={f.date && longDate(f.date)} /><Line k="Time" v={f.time && `${clockOf(f.time)} for ${f.hours} ${f.hours === 1 ? "hour" : "hours"}`} />
      {hall && (
        <div className="space-y-2.5 border-t pt-3">
          <Line k="Hall price" v={ghs(hall.venuePrice)} /><Line k="Cleaning fee" v={ghs(hall.cleaningFee)} />
          {chosen.map((s) => <Line key={s.id} k={s.name} v={s.price === null ? "To be quoted" : ghs(s.price)} />)}
          <div className="flex items-baseline justify-between gap-4 border-t pt-3"><dt className="font-semibold">Estimated total</dt><dd className="text-xl font-semibold text-charcoal">{ghs(total)}</dd></div>
          {chosen.some((s) => s.price === null) && <p className="text-sm text-taupe">Reception will add the price of quoted extras and confirm the final total with you.</p>}
        </div>
      )}
    </dl>
  );

  return (
    <>
      <PageHead eyebrow="Reservations" title="Book your event" image="interiors/white-chairs.jpg"><p>Send a request in about three minutes. Your date is held while reception reviews it, and you pay nothing now.</p></PageHead>
      <div id="booking" className="wrap grid scroll-mt-20 gap-10 py-10 lg:grid-cols-12 lg:py-16">
        <div className="lg:col-span-8">
          <ol className="mb-8 grid grid-cols-5 gap-2" aria-label="Booking steps">
            {STEPS.map((s, i) => (
              <li key={s} aria-current={i === step ? "step" : undefined}>
                <button type="button" disabled={i >= step} onClick={() => move(i)} className={cn("w-full border-t-4 pt-2 text-left text-sm", i <= step ? "border-bronze" : "border-line", i === step ? "font-semibold" : "text-taupe", i < step && "hover:text-charcoal hover:underline")}><span className="tnum">{i + 1}</span><span className="max-sm:sr-only">. {s}</span></button>
              </li>
            ))}
          </ol>
          <h2 ref={head} tabIndex={-1} className="display mb-6 text-3xl text-charcoal outline-none">{STEPS[step]}</h2>
          {errors.form && <p role="alert" className="mb-6 border-l-4 border-danger bg-[#f9e6e2] p-4 font-medium">{errors.form}</p>}

          <form noValidate onSubmit={(e) => { e.preventDefault(); if (step < 4) next(); else submit.mutate(); }}>
            <div key={step} className="animate-step">
            {step === 0 && (
              <div className="space-y-8">
                <fieldset>
                  <legend className="mb-3 font-semibold">Which hall?</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {halls.map((h) => (
                      <label key={h.id} className={cn("grid cursor-pointer grid-cols-[6.5rem_1fr] border bg-paper transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-bronze", f.hall === h.slug ? "border-charcoal ring-1 ring-charcoal" : "border-line hover:border-bronze")}>
                        <input type="radio" name="hall" className="sr-only" checked={f.hall === h.slug} onChange={() => set({ hall: h.slug, time: "" }, "hallId", "guestCount", "eventDate")} />
                        <Photo src={h.photos[0]?.url} alt="" className="h-full min-h-24 w-full" />
                        <span className="p-3"><span className="flex items-start justify-between gap-2 font-semibold">{h.name}{f.hall === h.slug && <Check className="mt-0.5 size-5 shrink-0 text-bronze" aria-hidden />}</span><span className="block text-sm text-taupe">{capacity(h)}</span><span className="tnum block text-sm font-semibold text-charcoal">{ghs(h.venuePrice + h.cleaningFee)}</span></span>
                      </label>
                    ))}
                  </div>
                  {errors.hallId && <p className="mt-2 text-sm font-medium text-danger">{errors.hallId}</p>}
                </fieldset>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="Event type" error={errors.eventType}><Select value={f.eventType} onChange={(e) => set({ eventType: e.target.value }, "eventType")}><option value="">Choose one</option>{EVENT_TYPES.map((t) => <option key={t}>{t}</option>)}</Select></Field>
                  <Field label="Expected guests" error={errors.guestCount} hint={hall && Number(f.guests) > 0 && Number(f.guests) < hall.capacityMin ? `${hall.name} is set up for ${capacity(hall)}. You can still book it.` : hall ? `This hall suits ${capacity(hall)}.` : undefined}><Input inputMode="numeric" value={f.guests} onChange={(e) => set({ guests: e.target.value.replace(/\D/g, "").slice(0, 5) }, "guestCount")} /></Field>
                </div>
              </div>
            )}

            {step === 1 && hall && (
              <div className="grid gap-10 md:grid-cols-[1.3fr_1fr]">
                <div>
                  <Availability hall={hall.slug} value={f.date} onChange={(date) => set({ date, time: "" }, "eventDate", "startTime")} maxMonths={business.maxAdvanceMonths} />
                  {f.date && dateStatus && !dateFree && !errors.eventDate && <p role="status" className="mt-3 font-medium text-danger">{hall.name} is not available on {longDate(f.date)}. Choose a green date.</p>}
                  {errors.eventDate && <p role="alert" className="mt-3 font-medium text-danger">{errors.eventDate}</p>}
                </div>
                <div className="space-y-5">
                  <Field label="How long do you need the hall?" error={errors.durationHours}><Select value={f.hours} onChange={(e) => set({ hours: Number(e.target.value) }, "startTime")}>{Array.from({ length: 24 }, (_, i) => i + 1).map((h) => <option key={h} value={h}>{h} {h === 1 ? "hour" : "hours"}</option>)}</Select></Field>
                  <Field label="Start time" error={errors.startTime || (timeFree ? undefined : "That time clashes with another event.")} hint={!f.date ? "Choose a date first." : f.time ? `Ends ${clock(new Date(Date.parse(`${f.date}T${f.time}:00Z`) + f.hours * 3_600_000))}${Number(f.time.slice(0, 2)) + f.hours > 24 ? " the next day" : ""}.` : undefined}>
                    <Select value={f.time} disabled={!dateFree || times.isPending} onChange={(e) => set({ time: e.target.value }, "startTime")}><option value="">{dateFree && times.isPending ? "Checking times" : "Choose a time"}</option>{times.data?.times.map((t) => <option key={t.time} value={t.time} disabled={!t.free}>{clockOf(t.time)}{t.free ? "" : " (taken)"}</option>)}</Select>
                  </Field>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-8">
                <fieldset>
                  <legend className="mb-1 font-semibold">Would you like any of these?</legend>
                  <p className="mb-4 text-taupe">All optional. Where no price is shown, reception will quote you.</p>
                  <div className="divide-y border-y">
                    {services.map((s) => (
                      <label key={s.id} className="flex cursor-pointer items-start gap-4 py-3.5 hover:bg-paper">
                        <input type="checkbox" className="mt-1 size-5 accent-bronze" checked={f.services.includes(s.id)} onChange={(e) => set({ services: e.target.checked ? [...f.services, s.id] : f.services.filter((x) => x !== s.id) }, "serviceIds")} />
                        <span className="flex-1"><span className="font-semibold">{s.name}</span><span className="block text-taupe">{s.description}</span></span>
                        <span className="tnum text-right text-[0.95rem]">{s.price === null ? <span className="text-taupe">Ask for a quote</span> : <strong>{ghs(s.price)}</strong>}</span>
                      </label>
                    ))}
                    {!services.length && <p className="py-4 text-taupe">No extras are offered online at the moment. Tell us what you need below.</p>}
                  </div>
                  {errors.serviceIds && <p className="mt-2 text-sm font-medium text-danger">{errors.serviceIds}</p>}
                </fieldset>
                <Field label="Special requests (optional)" error={errors.specialRequests} hint="Set-up time, seating layout, access needs, or anything else we should know."><Textarea rows={4} maxLength={1500} value={f.requests} onChange={(e) => set({ requests: e.target.value }, "specialRequests")} /></Field>
              </div>
            )}

            {step === 3 && (
              <div className="grid max-w-xl gap-5">
                <Field label="Full name" error={errors.fullName}><Input autoComplete="name" value={f.fullName} onChange={(e) => set({ fullName: e.target.value }, "fullName")} /></Field>
                <Field label="Phone number" error={errors.phone} hint="Reception will call this number."><Input type="tel" autoComplete="tel" placeholder="024 000 0000" value={f.phone} onChange={(e) => set({ phone: e.target.value }, "phone")} /></Field>
                <Field label="Email address" error={errors.email}><Input type="email" autoComplete="email" value={f.email} onChange={(e) => set({ email: e.target.value }, "email")} /></Field>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-6">
                <div className="bg-paper p-5 sm:p-7">{summary}</div>
                <dl className="space-y-2.5 bg-paper p-5 sm:p-7"><Line k="Name" v={f.fullName} /><Line k="Phone" v={f.phone} /><Line k="Email" v={f.email} />{f.requests && <Line k="Requests" v={f.requests} />}</dl>
                <p className="flex gap-3 text-taupe"><Info className="mt-0.5 size-5 shrink-0 text-bronze" aria-hidden /> This sends a request, not a payment. Reception will confirm the hall and agree the deposit with you.</p>
              </div>
            )}
            </div>

            <div className="mt-10 flex items-center justify-between gap-4 border-t pt-6">
              {step > 0 ? <Button variant="ghost" onClick={() => { setErrors({}); move(step - 1); }}>Back</Button> : <span />}
              <Button type="submit" size="lg" busy={submit.isPending}>{step < 4 ? "Continue" : "Send booking request"}</Button>
            </div>
          </form>
        </div>
        {step < 4 && <aside className="lg:col-span-4"><div className="bg-paper p-6 shadow-lift lg:sticky lg:top-28"><h2 className="mb-4 font-semibold">Your booking</h2>{summary}</div></aside>}
      </div>
    </>
  );
}

function Line({ k, v }: { k: string; v?: ReactNode }) {
  return <div className="flex justify-between gap-6"><dt className="shrink-0 text-taupe">{k}</dt><dd className={cn("min-w-0 text-right break-words", !v && "text-taupe/60")}>{v || "Not chosen"}</dd></div>;
}

type Public = { reference: string; status: Status; eventType: string; guestCount: number; startsAt: string; endsAt: string; specialRequests: string | null; cancelReason: string | null; hall: { name: string; slug: string; photo: { url: string; alt: string } | null }; contactName: string; contactPhone: string; contactEmail: string | null; hallPrice: number; cleaningFee: number; total: number; services: { name: string; price: number | null }[]; paid: number; balance: number; deposit: number; depositPercent: number; simulatedPayments: boolean; paymentInstructions: string | null };
const NEXT: Record<Status, string> = {
  PENDING: "Reception is reviewing your request and will call you. Your date is held in the meantime.",
  AWAITING_PAYMENT: "Your date is accepted. It is confirmed once the deposit is received.",
  CONFIRMED: "You are booked. We look forward to hosting you.",
  COMPLETED: "Thank you for hosting with us.",
  CANCELLED: "This booking has been cancelled and the date released.",
};

export function BookingStatus() {
  const { reference = "" } = useParams();
  const fresh = !!(useLocation().state as { fresh?: boolean } | null)?.fresh;
  // The celebration plays once, not again when the page is refreshed.
  useEffect(() => { if (fresh) history.replaceState({ ...history.state, usr: null }, ""); }, [fresh]);
  usePage(`Booking ${reference}`);
  const { business } = useOutletContext<Site>();
  // The key sits after the # so it is never sent in a web address or written to server logs.
  const [token] = useState(() => location.hash.slice(1));
  const headers = { "X-Booking-Token": token };
  const q = useQuery({ queryKey: ["booking", reference, token], queryFn: () => api<Public>(`/public/bookings/${reference}`, { headers }), refetchInterval: 20_000, staleTime: 0 });
  const pay = useMutation({ mutationFn: () => api(`/public/bookings/${reference}/simulate-payment`, { method: "POST", body: {}, headers }), onSettled: () => void q.refetch() });
  if (q.isPending) return <div className="wrap section text-taupe">Loading your booking.</div>;
  if (q.isError) return <div className="wrap section text-center"><h1 className="display text-3xl text-charcoal">We could not open that booking</h1><p className="mt-2 text-taupe">Look it up with your reference and phone number instead.</p><Button asChild className="mt-6"><Link to="/find-booking">Find my booking</Link></Button></div>;
  const b = q.data;
  const nextDay = b.startsAt.slice(0, 10) !== b.endsAt.slice(0, 10);
  return (
    <>
      <div className="on-dark bg-charcoal text-ivory print:bg-white print:text-ink">
        <div className="wrap py-12 lg:py-16">
          {b.status === "PENDING" && <p className="flex items-center gap-4 font-semibold text-champagne print:hidden"><BookingTick celebrate={fresh} /> Request received</p>}
          <h1 className="display mt-2 text-4xl sm:text-5xl">{b.eventType} at {b.hall.name}</h1>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 text-lg"><span>Reference <strong className="tnum select-all">{b.reference}</strong></span><StatusBadge status={b.status} className="text-base" /></div>
          <p className="mt-4 max-w-xl text-ivory/85">{NEXT[b.status]}{b.cancelReason ? ` Reason given: ${b.cancelReason}.` : ""}</p>
        </div>
      </div>
      <div className="wrap grid gap-10 py-12 lg:grid-cols-12 lg:py-16">
        <div className="space-y-10 lg:col-span-7">
          <section><h2 className="display mb-4 text-2xl text-charcoal">Event</h2><dl className="space-y-2.5"><Line k="Hall" v={<Link className="link" to={`/halls/${b.hall.slug}`}>{b.hall.name}</Link>} /><Line k="Date" v={longDate(b.startsAt)} /><Line k="Time" v={`${clock(b.startsAt)} to ${clock(b.endsAt)}${nextDay ? " the next day" : ""}`} /><Line k="Guests" v={b.guestCount} />{b.specialRequests && <Line k="Requests" v={b.specialRequests} />}</dl></section>
          <section><h2 className="display mb-4 text-2xl text-charcoal">Your details</h2><dl className="space-y-2.5"><Line k="Name" v={b.contactName} /><Line k="Phone" v={localPhone(b.contactPhone)} />{b.contactEmail && <Line k="Email" v={b.contactEmail} />}</dl></section>
          <div className="flex flex-wrap gap-3 print:hidden"><Button variant="outline" onClick={() => print()}><Printer /> Print or save</Button><Button asChild variant="outline"><a href={waLink(business.whatsapp, `Hello, I am asking about booking ${b.reference}.`)} target="_blank" rel="noreferrer">Ask on WhatsApp</a></Button></div>
          <p className="text-taupe print:hidden">Keep your reference. You can come back to this page any time from <Link className="link" to="/find-booking">Find my booking</Link>.</p>
        </div>
        <aside className="self-start bg-paper p-6 shadow-lift sm:p-8 lg:col-span-5">
          <h2 className="display mb-4 text-2xl text-charcoal">Estimated cost</h2>
          <dl className="tnum space-y-2.5">
            <Line k="Hall price" v={ghs(b.hallPrice)} /><Line k="Cleaning fee" v={ghs(b.cleaningFee)} />{b.services.map((s) => <Line key={s.name} k={s.name} v={s.price === null ? "To be quoted" : ghs(s.price)} />)}
            <div className="flex items-baseline justify-between border-t pt-3"><dt className="font-semibold">Total</dt><dd className="text-xl font-semibold text-charcoal">{ghs(b.total)}</dd></div>
            {b.paid > 0 && <Line k="Recorded so far" v={ghs(b.paid)} />}{b.balance > 0 && <Line k="Balance" v={ghs(b.balance)} />}
          </dl>
          {b.status === "AWAITING_PAYMENT" && (
            <div className="mt-6 border-t pt-5">
              {b.deposit > 0 ? <p>A deposit of <strong className="tnum">{ghs(b.deposit)}</strong> confirms your date.</p> : <p className="font-semibold text-bronze">Deposit covered. Reception will confirm your booking.</p>}
              <p className="mt-2 text-taupe">{b.paymentInstructions}</p>
              {b.simulatedPayments && b.deposit > 0 && (
                <div className="mt-5 border border-dashed border-bronze/60 p-4"><p className="font-semibold text-bronze">Demo only</p><p className="mb-3 text-sm">This button records a pretend deposit so you can see the rest of the process. No money is collected.</p><Button variant="outline" busy={pay.isPending} onClick={() => pay.mutate()}>Simulate the deposit</Button>{pay.isError && <p role="alert" className="mt-2 text-sm text-danger">{pay.error.message}</p>}</div>
              )}
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

export function FindBooking() {
  usePage("Find my booking");
  const go = useNavigate();
  const [f, setF] = useState({ reference: "", phone: "" });
  const find = useMutation({ mutationFn: () => api<{ reference: string; token: string }>("/public/bookings/find", { method: "POST", body: f }), onSuccess: (r) => go(`/booking/${r.reference}#${r.token}`) });
  const err = find.error as ApiError | null;
  useEffect(() => { if (find.isError) find.reset(); }, [f.reference, f.phone]);
  return (
    <>
      <PageHead eyebrow="Reservations" title="Find my booking" image="gallery/courtyard-conference-room.jpg"><p>Use the reference from your confirmation and the phone number you booked with.</p></PageHead>
      <form noValidate className="wrap section grid max-w-xl gap-5" onSubmit={(e) => { e.preventDefault(); find.mutate(); }}>
        <Field label="Booking reference" error={err?.fields.reference}><Input placeholder="TWE-XXXXXX" className="uppercase placeholder:normal-case" autoCapitalize="characters" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value.trim() })} /></Field>
        <Field label="Phone number" error={err?.fields.phone}><Input type="tel" autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        {err && !Object.keys(err.fields).length && <p role="alert" className="font-medium text-danger">{err.message}</p>}
        <div><Button type="submit" size="lg" busy={find.isPending}>Find booking</Button></div>
      </form>
    </>
  );
}
