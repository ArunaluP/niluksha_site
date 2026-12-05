"use client";

import { CalendarCheck2, Check, HeartHandshake, Lock, StopCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deliverBookingAction, endBookingEarlyAction } from "@/app/(app)/_actions/bookings";
import { Button, cn, Field, niceDate, Textarea } from "@/components/ui";
import { Dialog } from "@/components/ui/client";
import { addDays } from "@/lib/dates";

type DeliveredDay = { dayNo: number; serviceDate: string; employeeName: string | null; deliveredAt: string; deliveredByName: string | null };

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

/**
 * "Deliver": the caregiver arrived and care starts (the first time) or continues.
 * Days are ticked in order; "Select all days" marks the whole session at once.
 * The first delivery sets the real start time, and moves the session to today
 * when it's later than the booked date.
 */
export function DeliverButton({
  booking,
  delivered,
  today,
  now,
  size = "md",
}: {
  booking: { id: number; bookingNo: string; serviceDate: string; days: number; deliveredDays: number; employeeName: string | null };
  delivered: DeliveredDay[];
  today: string;
  /** Current time text for "care starts now" (server time, Sri Lanka). */
  now: string;
  size?: "sm" | "md";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const remaining = booking.days - booking.deliveredDays;
  const first = booking.deliveredDays === 0;
  const tooEarly = first && today < booking.serviceDate;
  // the first delivery moves a late session to start today
  const start0 = first && today > booking.serviceDate ? today : booking.serviceDate;
  const moved = start0 !== booking.serviceDate;
  const [count, setCount] = useState(remaining);
  const all = count === remaining;

  function save() {
    start(async () => {
      const r = await deliverBookingAction({ id: booking.id, days: all ? "all" : count });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(r.data.status === "delivered" ? "All days delivered — invoice created" : `Delivered: ${r.data.deliveredDays} of ${r.data.days} days`);
      setOpen(false);
      router.refresh();
    });
  }

  if (tooEarly) {
    return (
      <Button variant="primary" size={size} disabled title="Delivery can be marked from the booked start date">
        <HeartHandshake size={15} /> Deliver from {niceDate(booking.serviceDate)}
      </Button>
    );
  }

  return (
    <>
      <Button
        variant="primary"
        size={size}
        onClick={() => {
          setCount(remaining);
          setOpen(true);
        }}
      >
        <HeartHandshake size={15} /> {first ? "Deliver" : `Deliver more days (${booking.deliveredDays}/${booking.days})`}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Deliver ${booking.bookingNo}`}
        subtitle={booking.employeeName ? `${booking.employeeName} has arrived and care starts.` : "The caregiver has arrived and care starts."}
      >
        <div className="space-y-4">
          {first && (
            <div className="rounded-xl bg-teal-50/90 px-4 py-3 text-sm text-teal-800">
              <div className="font-medium">Care starts now: {now}</div>
              {moved && (
                <div className="mt-1 text-[13px]">
                  Booked for {niceDate(booking.serviceDate)}: the session moves to {niceDate(start0)} – {niceDate(addDays(start0, booking.days - 1))} ({booking.days} day
                  {booking.days === 1 ? "" : "s"}).
                </div>
              )}
            </div>
          )}

          {booking.days > 1 && (
            <div>
              <label className="mb-2 flex cursor-pointer items-center gap-2.5 rounded-xl bg-white/70 px-3 py-2.5 text-sm font-medium">
                <input type="checkbox" checked={all} onChange={(e) => setCount(e.target.checked ? remaining : 1)} className="h-4 w-4 accent-[#6658f5]" />
                Select all days ({remaining === booking.days ? `all ${booking.days}` : `the remaining ${remaining}`})
              </label>
              <div className="max-h-[42vh] space-y-1 overflow-y-auto scroll-thin">
                {Array.from({ length: booking.days }, (_, i) => {
                  const dayNo = i + 1;
                  const done = delivered.find((d) => d.dayNo === dayNo);
                  const date = done?.serviceDate ?? addDays(start0, i);
                  const offset = dayNo - booking.deliveredDays; // 1 = next day to deliver
                  const ticked = !done && offset <= count;
                  return (
                    <label
                      key={dayNo}
                      className={cn(
                        "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition",
                        done ? "bg-emerald-50/70 text-emerald-800" : ticked ? "bg-accent-soft/70" : "bg-white/40 hover:bg-white/70",
                        !done && "cursor-pointer",
                      )}
                    >
                      {done ? (
                        <span className="flex h-4 w-4 items-center justify-center rounded bg-emerald-500 text-white">
                          <Check size={11} strokeWidth={3} />
                        </span>
                      ) : (
                        // days go in order: ticking a day ticks the ones before it, unticking unticks the ones after
                        <input type="checkbox" checked={ticked} onChange={(e) => setCount(e.target.checked ? offset : offset - 1)} className="h-4 w-4 accent-[#6658f5]" />
                      )}
                      <span className="w-14 font-medium">Day {dayNo}</span>
                      <span className="flex-1">{niceDate(date)}</span>
                      {done && (
                        <span className="text-[11px] text-emerald-700/90">
                          {clock.format(new Date(done.deliveredAt))}
                          {done.employeeName ? ` · ${done.employeeName}` : ""}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <p className="text-xs text-muted">
            {booking.deliveredDays + count === booking.days
              ? "All days will be delivered: the booking is completed and the invoice is created."
              : `${booking.deliveredDays + count} of ${booking.days} days will be delivered; the booking stays "In service" until the rest are delivered.`}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={save} disabled={pending || count < 1}>
              <CalendarCheck2 size={15} /> {pending ? "Saving…" : `Deliver ${count === 1 ? "1 day" : `${count} days`}`}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}

/** The patient no longer needs care: end after the delivered days (invoice for those days only). */
export function EndEarlyButton({ booking, size = "md" }: { booking: { id: number; bookingNo: string; days: number; deliveredDays: number }; size?: "sm" | "md" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  return (
    <>
      <Button variant="secondary" size={size} onClick={() => setOpen(true)}>
        <StopCircle size={15} /> End session early
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`End ${booking.bookingNo} early?`} subtitle="The patient no longer needs care.">
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl bg-amber-50/90 px-4 py-3 text-sm text-amber-900">
            <Lock size={15} className="mt-0.5 shrink-0" />
            <div>
              The session ends after the <b>{booking.deliveredDays}</b> delivered day{booking.deliveredDays === 1 ? "" : "s"} (of {booking.days}). The invoice is created for{" "}
              {booking.deliveredDays} day{booking.deliveredDays === 1 ? "" : "s"} only. This can&apos;t be undone.
            </div>
          </div>
          <Field label="Reason (optional)">
            <Textarea value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Patient discharged" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await endBookingEarlyAction({ id: booking.id, note: note.trim() || undefined });
                  if (!r.ok) return void toast.error(r.error);
                  toast.success("Session ended — invoice created");
                  setOpen(false);
                  router.refresh();
                })
              }
            >
              {pending ? "Ending…" : `End after ${booking.deliveredDays} day${booking.deliveredDays === 1 ? "" : "s"}`}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
