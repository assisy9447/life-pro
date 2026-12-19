"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Plus,
  Receipt,
  Repeat,
  Trash2,
  X,
} from "lucide-react";
import { Eyebrow, Panel, PanelHead, Select } from "../ui";
import { CountUp, RiseText, burst, cheer } from "../motion";
import { TONE, fmt, uid, useDay, type Tone } from "../store";
import { calendarStore, iso, KINDS, KIND_TONE, type CalEvent, type Kind } from "../data/calendar";
import { moneyStore, daysUntil, isPaid, nextDue, monthKey, CURRENCY } from "../data/money";

interface UnifiedItem {
  id: string;
  source: "event" | "block" | "bill";
  title: string;
  date: string;
  start?: number;
  end?: number;
  kind: Kind;
  tone: Tone;
  where?: string;
  weekly?: boolean;
  task?: boolean;
  done?: boolean;
  rawId: string;
  billDay?: number;
  amount?: number;
  meta?: string;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const monIndex = (d: Date) => (d.getDay() + 6) % 7;

function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function startOfMonthGrid(year: number, month: number) {
  const first = new Date(year, month, 1);
  return addDays(first, -monIndex(first));
}

function startOfWeek(d: Date) {
  return addDays(d, -monIndex(d));
}

function formatMonth(y: number, m: number) {
  return new Date(y, m, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

export default function CalendarPage({ now }: { now: Date }) {
  const cal = calendarStore.use() ?? calendarStore.get();
  const dayState = useDay();
  const money = moneyStore.use() ?? moneyStore.get();

  const todayKey = iso(now);
  const [mode, setMode] = useState<"month" | "week">("month");
  const [cursor, setCursor] = useState(() => new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  const [selected, setSelected] = useState(todayKey);
  const [filters, setFilters] = useState<Kind[]>([]);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);

  // Add form
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<Kind>("me");
  const [time, setTime] = useState("");
  const [where, setWhere] = useState("");
  const [isTask, setIsTask] = useState(false);
  const [weekly, setWeekly] = useState(false);

  const visibleDays = useMemo(() => {
    if (mode === "week") {
      const s = startOfWeek(cursor);
      return Array.from({ length: 7 }, (_, i) => addDays(s, i));
    }
    const s = startOfMonthGrid(cursor.getFullYear(), cursor.getMonth());
    return Array.from({ length: 42 }, (_, i) => addDays(s, i));
  }, [mode, cursor]);

  const itemsByDate = useMemo(() => {
    const map = new Map<string, UnifiedItem[]>();
    const push = (item: UnifiedItem) => {
      if (filters.length && !filters.includes(item.kind)) return;
      const arr = map.get(item.date) ?? [];
      arr.push(item);
      map.set(item.date, arr);
    };

    const visibleKeys = new Set(visibleDays.map(iso));

    // 1. Calendar events & tasks (plus weekly expansion)
    for (const ev of cal.events) {
      if (ev.weekly) {
        const wd = new Date(`${ev.date}T12:00:00`).getDay();
        for (const d of visibleDays) {
          if (d.getDay() === wd) {
            push({
              id: `${ev.id}-${iso(d)}`,
              rawId: ev.id,
              source: "event",
              title: ev.title,
              date: iso(d),
              start: ev.start,
              end: ev.end,
              kind: ev.kind,
              tone: KIND_TONE[ev.kind],
              where: ev.where,
              weekly: true,
              task: ev.task,
              done: ev.done,
            });
          }
        }
      } else if (visibleKeys.has(ev.date) || ev.date === selected) {
        push({
          id: ev.id,
          rawId: ev.id,
          source: "event",
          title: ev.title,
          date: ev.date,
          start: ev.start,
          end: ev.end,
          kind: ev.kind,
          tone: KIND_TONE[ev.kind],
          where: ev.where,
          task: ev.task,
          done: ev.done,
        });
      }
    }

    // 2. Today's blocks from Today page
    if (dayState && (visibleKeys.has(todayKey) || selected === todayKey)) {
      for (const b of dayState.blocks) {
        push({
          id: `blk-${b.id}`,
          rawId: b.id,
          source: "block",
          title: b.title,
          date: todayKey,
          start: b.start,
          end: b.end,
          kind: "work",
          tone: b.tone,
          where: b.where,
          done: b.done,
          meta: "Today block",
        });
      }
    }

    // 3. Unpaid bills from Money (paid bills leave the calendar!)
    for (const b of money.bills) {
      if (isPaid(b, now)) continue;
      const due = iso(nextDue(b.day, now));
      if (visibleKeys.has(due) || selected === due) {
        push({
          id: `bill-${b.id}`,
          rawId: b.id,
          source: "bill",
          title: `${b.name} · ${CURRENCY}${b.amount}`,
          date: due,
          kind: "money",
          tone: "sun",
          billDay: b.day,
          amount: b.amount,
          meta: b.kind === "sub" ? "Subscription" : "Bill due",
        });
      }
    }

    map.forEach((arr) =>
      arr.sort((a, b) => {
        if (a.start == null && b.start != null) return -1;
        if (a.start != null && b.start == null) return 1;
        return (a.start ?? 0) - (b.start ?? 0);
      }),
    );

    return map;
  }, [cal.events, dayState, money.bills, visibleDays, filters, todayKey, now, selected]);

  const upcomingBills = useMemo(
    () =>
      money.bills
        .filter((b) => !isPaid(b, now))
        .map((b) => ({ bill: b, days: daysUntil(b.day, now) }))
        .filter((x) => x.days <= 7)
        .sort((a, b) => a.days - b.days),
    [money.bills, now],
  );

  const upcomingEvents = useMemo(() => {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const end = start + 7 * 86_400_000;
    return cal.events
      .filter((e) => {
        if (e.weekly || (e.task && e.done)) return false;
        const t = new Date(`${e.date}T00:00:00`).getTime();
        return t >= start && t <= end;
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [cal.events, now]);

  const selectedItems = itemsByDate.get(selected) ?? [];
  const selectedDate = new Date(`${selected}T12:00:00`);

  const stats = useMemo(() => {
    const unpaidBills = money.bills.filter((b) => !isPaid(b, now)).length;
    const tasksLeft = cal.events.filter((e) => e.task && !e.done).length;
    const totalEvents = cal.events.length;
    return { totalEvents, tasksLeft, unpaidBills };
  }, [cal.events, money.bills, now]);

  const toggleFilter = (k: Kind) =>
    setFilters((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));

  const stepCursor = (dir: number) => {
    setCursor((d) => {
      const n = new Date(d);
      if (mode === "week") n.setDate(n.getDate() + dir * 7);
      else n.setMonth(n.getMonth() + dir);
      return n;
    });
  };

  const moveEventToDate = (rawId: string, newDate: string) => {
    calendarStore.update((s) => ({
      ...s,
      events: s.events.map((e) => (e.id === rawId ? { ...e, date: newDate } : e)),
    }));
    setSelected(newDate);
  };

  const toggleTask = (rawId: string, e: React.MouseEvent) => {
    const ev = cal.events.find((x) => x.id === rawId);
    if (ev && !ev.done) burst(e.clientX, e.clientY, { count: 10, word: cheer() });
    calendarStore.update((s) => ({
      ...s,
      events: s.events.map((x) => (x.id === rawId ? { ...x, done: !x.done } : x)),
    }));
  };

  const deleteEvent = (rawId: string) => {
    calendarStore.update((s) => ({
      ...s,
      events: s.events.filter((x) => x.id !== rawId),
    }));
  };

  const markBillPaid = (rawId: string, day: number, e: React.MouseEvent) => {
    burst(e.clientX, e.clientY, { count: 14, word: "Paid!" });
    moneyStore.update((s) => ({
      ...s,
      bills: s.bills.map((b) =>
        b.id === rawId ? { ...b, paidMonth: monthKey(nextDue(day, now)) } : b,
      ),
    }));
  };

  const addItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    let start: number | undefined;
    let end: number | undefined;
    if (!isTask && time && /^\d{2}:\d{2}$/.test(time)) {
      const [hh, mm] = time.split(":").map(Number);
      start = hh * 60 + mm;
      end = Math.min(1440, start + 60);
    }
    const ev: CalEvent = {
      id: uid(),
      title: title.trim(),
      date: selected,
      start,
      end,
      kind,
      where: where.trim() || undefined,
      task: isTask || undefined,
      weekly: weekly || undefined,
    };
    calendarStore.update((s) => ({ ...s, events: [...s.events, ev] }));
    burst(window.innerWidth / 2, window.innerHeight / 2, { count: 10 });
    setTitle("");
    setTime("");
    setWhere("");
    setIsTask(false);
    setWeekly(false);
    setShowAdd(false);
  };

  const toneInk = (t: Tone) => (TONE[t].ink === TONE.ink.ink ? "var(--dl-slate)" : TONE[t].ink);

  const headerLabel =
    mode === "month"
      ? formatMonth(cursor.getFullYear(), cursor.getMonth())
      : `${visibleDays[0].toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${visibleDays[6].toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;

  return (
    <div className="space-y-5 pb-6">
      {/* Hero */}
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5 }}
        className="dl-light relative overflow-hidden rounded-[28px] p-5 text-white sm:p-8"
        style={{ background: "linear-gradient(125deg, #2d43d6 0%, #5c57f5 55%, #1d8fe1 100%)" }}
      >
        <span className="pointer-events-none absolute -top-16 -right-12 h-56 w-56 rounded-full bg-white/12" />
        <span className="pointer-events-none absolute -bottom-20 left-1/3 h-44 w-44 rounded-full bg-white/10" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-white/80 uppercase">
              <CalendarDays className="h-3.5 w-3.5" /> Connected Calendar
            </p>
            <h1 className="mt-2 text-[42px] leading-[0.98] sm:text-[54px]">
              <RiseText text={headerLabel} />
            </h1>
            <p className="mt-2 max-w-[460px] text-[14px] text-white/85">
              Events, dated tasks, today&apos;s blocks, and unpaid bills in one view. Drag any event onto another day to reschedule.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:w-auto sm:min-w-[330px]">
            {[
              { k: "Events", v: stats.totalEvents },
              { k: "Due tasks", v: stats.tasksLeft },
              { k: "Unpaid bills", v: stats.unpaidBills },
            ].map((x) => (
              <div key={x.k} className="rounded-2xl border border-white/25 bg-white/12 px-3.5 py-2.5 backdrop-blur-md">
                <p className="text-[10.5px] font-semibold tracking-[0.1em] text-white/75 uppercase">{x.k}</p>
                <p className="dl-display mt-0.5 text-[28px] leading-none tabular-nums">
                  <CountUp value={x.v} />
                </p>
              </div>
            ))}
          </div>
        </div>
      </motion.div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-full border bg-[var(--dl-surface)] p-1" style={{ borderColor: "var(--dl-line)" }}>
            <button onClick={() => stepCursor(-1)} aria-label="Previous" className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--dl-surface-2)]">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={() => {
                setCursor(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
                setSelected(todayKey);
              }}
              className="h-8 rounded-full px-3 text-[12.5px] font-semibold hover:bg-[var(--dl-surface-2)]"
            >
              Today
            </button>
            <button onClick={() => stepCursor(1)} aria-label="Next" className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--dl-surface-2)]">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 rounded-full bg-[var(--dl-surface-2)] p-1" role="tablist">
            {(["month", "week"] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                className="relative h-8 rounded-full px-3.5 text-[12.5px] font-semibold capitalize"
                style={{ color: mode === m ? "var(--dl-ink)" : "var(--dl-ink-3)" }}
              >
                {mode === m && <motion.span layoutId="dl-cal-mode" className="absolute inset-0 rounded-full bg-white shadow-sm" transition={{ type: "spring", stiffness: 420, damping: 32 }} />}
                <span className="relative">{m}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Kind filters */}
        <div className="flex flex-wrap items-center gap-1.5">
          {KINDS.map((k) => {
            const on = filters.includes(k.id);
            const ink = toneInk(k.tone);
            return (
              <button
                key={k.id}
                onClick={() => toggleFilter(k.id)}
                className="flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-semibold transition-all"
                style={{
                  borderColor: on ? "transparent" : "var(--dl-line)",
                  background: on ? TONE[k.tone].soft : "var(--dl-surface)",
                  color: on ? ink : "var(--dl-ink-2)",
                }}
              >
                <span className="h-2 w-2 rounded-full" style={{ background: ink }} />
                {k.label}
              </button>
            );
          })}
          {filters.length > 0 && (
            <button onClick={() => setFilters([])} className="h-8 px-2 text-[12px] font-semibold text-[var(--dl-ink-3)] hover:text-[var(--dl-ink)]">
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Main Grid + Day Inspector */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
        <Panel pad={false} className="overflow-hidden">
          <div className="grid grid-cols-7 border-b text-center text-[11px] font-semibold tracking-[0.12em] text-[var(--dl-ink-3)] uppercase" style={{ borderColor: "var(--dl-line)" }}>
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-3">{w}</div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {visibleDays.map((d) => {
              const key = iso(d);
              const isToday = key === todayKey;
              const isSel = key === selected;
              const inMonth = mode === "week" || d.getMonth() === cursor.getMonth();
              const list = itemsByDate.get(key) ?? [];
              const maxShow = mode === "week" ? 8 : 3;
              const isDrop = dropKey === key;

              return (
                <div
                  key={key}
                  onClick={() => setSelected(key)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dropKey !== key) setDropKey(key);
                  }}
                  onDragLeave={() => dropKey === key && setDropKey(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    const id = e.dataTransfer.getData("text/plain") || dragId;
                    setDropKey(null);
                    setDragId(null);
                    if (id) moveEventToDate(id, key);
                  }}
                  className={`flex cursor-pointer flex-col border-r border-b p-1.5 transition-colors sm:p-2 ${mode === "week" ? "min-h-[260px]" : "min-h-[82px] sm:min-h-[112px]"}`}
                  style={{
                    borderColor: "var(--dl-line)",
                    background: isDrop
                      ? "var(--dl-primary-soft)"
                      : isSel
                        ? "color-mix(in srgb, var(--dl-primary-soft) 50%, var(--dl-surface))"
                        : inMonth
                          ? "var(--dl-surface)"
                          : "var(--dl-surface-2)",
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-semibold tabular-nums ${isToday ? "bg-[var(--dl-primary)] text-white" : ""}`}
                      style={{ color: isToday ? "#fff" : inMonth ? "var(--dl-ink)" : "var(--dl-ink-3)" }}
                    >
                      {d.getDate()}
                    </span>
                    {list.length > maxShow && (
                      <span className="text-[10px] font-semibold text-[var(--dl-ink-3)]">+{list.length - maxShow}</span>
                    )}
                  </div>
                  <div className="mt-1 space-y-1">
                    {list.slice(0, maxShow).map((it) => {
                      const draggable = it.source === "event" && !it.weekly;
                      const ink = toneInk(it.tone);
                      return (
                        <div
                          key={it.id}
                          draggable={draggable}
                          onDragStart={(e) => {
                            if (!draggable) return;
                            e.dataTransfer.setData("text/plain", it.rawId);
                            setDragId(it.rawId);
                          }}
                          onDragEnd={() => {
                            setDragId(null);
                            setDropKey(null);
                          }}
                          className={`flex items-center gap-1 truncate rounded-[7px] px-1.5 py-0.5 text-[10.5px] font-semibold leading-tight sm:text-[11px] ${draggable ? "cursor-grab active:cursor-grabbing" : ""} ${it.done ? "line-through opacity-55" : ""}`}
                          style={{ background: TONE[it.tone].soft, color: ink }}
                          title={it.title}
                        >
                          {it.source === "bill" && <Receipt className="h-2.5 w-2.5 shrink-0" />}
                          {it.weekly && <Repeat className="h-2.5 w-2.5 shrink-0" />}
                          <span className="truncate">
                            {it.start != null && mode === "week" ? `${fmt(it.start)} ` : ""}
                            {it.title}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>

        {/* Selected Day Inspector */}
        <Panel>
          <PanelHead
            icon={CalendarDays}
            tone="violet"
            title={selected === todayKey ? "Today" : selectedDate.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
            sub={`${selectedItems.length} ${selectedItems.length === 1 ? "item" : "items"} scheduled`}
            right={
              <button className="dl-btn dl-btn-sm dl-btn-primary" onClick={() => setShowAdd((v) => !v)}>
                {showAdd ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                {showAdd ? "Cancel" : "Add"}
              </button>
            }
          />

          <AnimatePresence initial={false}>
            {showAdd && (
              <motion.form
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                onSubmit={addItem}
                className="mb-4 overflow-hidden rounded-2xl bg-[var(--dl-surface-2)] p-3.5"
              >
                <input
                  className="dl-input h-9 bg-white"
                  placeholder="Event or task title…"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  autoFocus
                />
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
                    {KINDS.map((k) => (
                      <option key={k.id} value={k.id}>{k.label}</option>
                    ))}
                  </Select>
                  <input
                    type="time"
                    disabled={isTask}
                    className="dl-input h-9 bg-white disabled:opacity-45"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                  />
                </div>
                <input
                  className="dl-input mt-2 h-9 bg-white"
                  placeholder="Location (optional)"
                  value={where}
                  onChange={(e) => setWhere(e.target.value)}
                />
                <div className="mt-2.5 flex items-center gap-4 text-[12.5px] font-medium">
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input type="checkbox" checked={isTask} onChange={(e) => setIsTask(e.target.checked)} className="accent-[var(--dl-primary)]" />
                    Task
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input type="checkbox" checked={weekly} onChange={(e) => setWeekly(e.target.checked)} className="accent-[var(--dl-primary)]" />
                    Repeat weekly
                  </label>
                  <button className="dl-btn dl-btn-sm dl-btn-primary ml-auto" disabled={!title.trim()}>
                    Save
                  </button>
                </div>
              </motion.form>
            )}
          </AnimatePresence>

          <div className="divide-y divide-[var(--dl-line)]">
            {selectedItems.length === 0 && (
              <div className="py-10 text-center">
                <p className="dl-display text-[24px] text-[var(--dl-ink-2)]">Open day</p>
                <p className="mt-1 text-[13px] text-[var(--dl-ink-3)]">Nothing on {selectedDate.toLocaleDateString("en-GB", { day: "numeric", month: "long" })} yet.</p>
              </div>
            )}
            <AnimatePresence initial={false}>
              {selectedItems.map((it) => {
                const ink = toneInk(it.tone);
                return (
                  <motion.div
                    key={it.id}
                    layout
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, height: 0 }}
                    className="group flex items-start gap-3 py-3"
                  >
                    {it.source === "event" && it.task ? (
                      <button
                        className="dl-check mt-0.5"
                        data-on={!!it.done}
                        onClick={(e) => toggleTask(it.rawId, e)}
                        aria-label={it.done ? "Mark not done" : "Mark done"}
                      >
                        {it.done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                      </button>
                    ) : (
                      <span
                        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]"
                        style={{ background: TONE[it.tone].soft, color: ink }}
                      >
                        {it.source === "bill" ? (
                          <Receipt className="h-4 w-4" />
                        ) : (
                          <Clock className="h-4 w-4" />
                        )}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className={`text-[14px] font-semibold leading-snug ${it.done ? "text-[var(--dl-ink-3)] line-through" : ""}`}>
                        {it.title}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[var(--dl-ink-3)]">
                        {it.start != null && (
                          <span className="tabular-nums">
                            {fmt(it.start)}
                            {it.end != null ? `–${fmt(it.end)}` : ""}
                          </span>
                        )}
                        {it.where && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" /> {it.where}
                          </span>
                        )}
                        {it.weekly && (
                          <span className="inline-flex items-center gap-1">
                            <Repeat className="h-3 w-3" /> Weekly
                          </span>
                        )}
                        {it.meta && <span>{it.meta}</span>}
                      </p>
                    </div>
                    {it.source === "bill" && it.billDay != null && (
                      <button className="dl-btn dl-btn-sm dl-btn-ghost shrink-0" onClick={(e) => markBillPaid(it.rawId, it.billDay!, e)}>
                        <Check className="h-3.5 w-3.5" /> Pay
                      </button>
                    )}
                    {it.source === "block" && (
                      <a href="#today" className="dl-chip dl-chip-grey shrink-0">Today ↗</a>
                    )}
                    {it.source === "event" && (
                      <button
                        aria-label="Delete event"
                        onClick={() => deleteEvent(it.rawId)}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--dl-ink-3)] opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[var(--dl-coral-soft)] hover:text-[var(--dl-coral)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>

          <div className="mt-auto pt-4">
            <Eyebrow>Coming up next 7 days</Eyebrow>
            <div className="flex flex-wrap gap-1.5">
              {upcomingEvents.slice(0, 3).map((ev) => (
                <button
                  key={ev.id}
                  onClick={() => setSelected(ev.date)}
                  className="dl-chip cursor-pointer"
                  style={{ background: TONE[KIND_TONE[ev.kind]].soft, color: toneInk(KIND_TONE[ev.kind]) }}
                >
                  <Clock className="h-3 w-3" /> {ev.title}
                </button>
              ))}
              {upcomingBills.slice(0, 2).map(({ bill, days }) => (
                <a key={bill.id} href="#money" className="dl-chip dl-chip-sun">
                  <Receipt className="h-3 w-3" /> {bill.name} ({days === 0 ? "today" : `${days}d`})
                </a>
              ))}
              {upcomingEvents.length === 0 && upcomingBills.length === 0 && (
                <p className="text-[12.5px] text-[var(--dl-ink-3)]">Nothing coming up in the next 7 days.</p>
              )}
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
