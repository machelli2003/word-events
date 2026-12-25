import { CircleCheck } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { api, ApiError } from "@/lib/api";

const EMPTY = { name: "", phone: "", email: "", message: "" };
export function ContactForm() {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const bind = (k: keyof typeof EMPTY) => ({ value: form[k], onChange: (e: any) => { setForm({ ...form, [k]: e.target.value }); setErrors({ ...errors, [k]: "", form: "" }); } });
  if (state === "sent") return (
    <div role="status" className="border-l-4 border-champagne bg-paper p-6"><p className="flex items-center gap-2 text-lg font-semibold text-charcoal"><CircleCheck className="size-5" aria-hidden /> Message sent</p><p className="mt-1 text-taupe">Reception can now see it. If it is urgent, call 024 932 3268.</p><button className="link mt-3" onClick={() => { setForm(EMPTY); setState("idle"); }}>Send another message</button></div>
  );
  return (
    <form noValidate className="grid gap-5 sm:grid-cols-2" onSubmit={async (e) => {
      e.preventDefault(); setState("busy");
      try { await api("/public/enquiries", { method: "POST", body: form }); setState("sent"); }
      catch (err) { const x = err as ApiError; setErrors({ ...x.fields, form: x.message }); setState("idle"); }
    }}>
      <Field label="Name" error={errors.name}><Input autoComplete="name" {...bind("name")} /></Field>
      <Field label="Phone number" error={errors.phone}><Input type="tel" autoComplete="tel" placeholder="024 000 0000" {...bind("phone")} /></Field>
      <Field label="Email (optional)" error={errors.email} className="sm:col-span-2"><Input type="email" autoComplete="email" {...bind("email")} /></Field>
      <Field label="Message" error={errors.message} className="sm:col-span-2"><Textarea rows={5} {...bind("message")} /></Field>
      <div className="flex flex-wrap items-center gap-4 sm:col-span-2"><Button type="submit" size="lg" busy={state === "busy"}>Send message</Button>{errors.form && <p role="alert" className="font-medium text-danger">{errors.form}</p>}</div>
    </form>
  );
}
