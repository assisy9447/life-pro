"use client";

import { AnimatePresence, motion } from "framer-motion";
import { BellRing, BookOpen, CalendarDays, Check, Droplet, Pill, Receipt, type LucideIcon } from "lucide-react";
import { Panel, PanelHead } from "./ui";
import { TONE, type Tone } from "./store";
import { burst, cheer } from "./motion";
import { calendarStore, iso } from "./data/calendar";
import { healthStore } from "./data/health";
import { libraryStore, librarySummary, readPages } from "./data/library";
import { CURRENCY, daysUntil, isPaid, monthKey, moneyStore, nextDue } from "./data/money";

type Row = {
  id: string;
  source: string;
  Icon: LucideIcon;
  tone: Tone;
  title: string;
  when: string;
  priority: number;
  go: string;
  action?: { label: string; run: () => void };
};

const whenLabel = (n: number) => (n <= 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`);

function daysBetween(dateIso: string, now: Date) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = dateIso.split("-").map(Number);
  const target = new Date(y, (m || 1) - 1, d || 1);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

/**
 * Gathers live actionable items across Money, Health, Calendar, and Library
 * so Today stays connected to every active tab.
 */
export default function NeedsAttention({ now }: { now: Date }) {
  const money = moneyStore.use() ?? moneyStore.get();
  const health = healthStore.use() ?? healthStore.get();
  const cal = calendarStore.use() ?? calendarStore.get();
  const lib = libraryStore.use() ?? libraryStore.get();
  const rows: Row[] = [];

  // 1. Money: unpaid bills due within 14 days
  for (const b of money.bills) {
    const d = daysUntil(b.day, now);
    if (d <= 14 && !isPaid(b, now)) {
      rows.push({
        id: `bill-${b.id}`,
        source: "Money",
        Icon: Receipt,
        tone: "sun",
        title: `${b.name} · ${CURRENCY}${b.amount.toLocaleString("en-IN")}`,
        when: d <= 0 ? "Due today" : `Due ${whenLabel(d).toLowerCase()}`,
        priority: d,
        go: "money",
        action: {
          label: "Mark as paid",
          run: () =>
            moneyStore.update((s) => ({
              ...s,
              bills: s.bills.map((x) => (x.id === b.id ? { ...x, paidMonth: monthKey(nextDue(b.day, now)) } : x)),
            })),
        },
      });
    }
  }

  // 2. Health: unlogged medications
  for (const med of health.meds ?? []) {
    if (!med.done) {
      rows.push({
        id: `med-${med.id}`,
        source: "Health",
        Icon: Pill,
        tone: "coral",
        title: `${med.name}${med.dose ? ` · ${med.dose}` : ""}`,
        when: med.time ? `Scheduled ${med.time}` : "Today's dose",
        priority: 0.5,
        go: "health",
        action: {
          label: "Taken",
          run: () =>
            healthStore.update((s) => ({
              ...s,
              meds: (s.meds ?? []).map((x) => (x.id === med.id ? { ...x, done: true } : x)),
            })),
        },
      });
    }
  }

  // 3. Health: gentle hydration nudge if water is below goal
  if (health.water.goal > 0 && health.water.glasses < health.water.goal) {
    const left = health.water.goal - health.water.glasses;
    rows.push({
      id: "health-water",
      source: "Health",
      Icon: Droplet,
      tone: "sky",
      title: `Drink ${left} more ${left === 1 ? "glass" : "glasses"}`,
      when: `${health.water.glasses} of ${health.water.goal} today`,
      priority: 1.5,
      go: "health",
      action: {
        label: "+1 glass",
        run: () => {
          const d = new Date();
          healthStore.update((s) => ({
            ...s,
            water: {
              ...s.water,
              glasses: Math.min(s.water.goal + 4, s.water.glasses + 1),
              last: d.getHours() * 60 + d.getMinutes(),
            },
          }));
        },
      },
    });
  }

  // 4. Calendar: upcoming task events & near events within 7 days
  const todayIso = iso(now);
  for (const ev of cal.events) {
    if (ev.done || ev.date < todayIso) continue;
    const d = daysBetween(ev.date, now);
    if (d <= 7 && (ev.task || d <= 2)) {
      rows.push({
        id: `cal-${ev.id}`,
        source: "Calendar",
        Icon: CalendarDays,
        tone: "violet",
        title: ev.title,
        when: `${whenLabel(d)}${ev.where ? ` · ${ev.where}` : ""}`,
        priority: d + 0.2,
        go: "calendar",
        action: ev.task
          ? {
              label: "Done",
              run: () =>
                calendarStore.update((s) => ({
                  ...s,
                  events: s.events.map((x) => (x.id === ev.id ? { ...x, done: true } : x)),
                })),
            }
          : undefined,
      });
    }
  }

  // 5. Library: active book reading nudge
  const lsum = librarySummary(lib);
  if (lsum.current && lsum.current.page < lsum.current.pages) {
    const bk = lsum.current;
    rows.push({
      id: `lib-${bk.id}`,
      source: "Library",
      Icon: BookOpen,
      tone: "green",
      title: `Read ${bk.title}`,
      when: `Page ${bk.page} of ${bk.pages}`,
      priority: 4,
      go: "library",
      action: {
        label: "+10 pages",
        run: () => readPages(10),
      },
    });
  }

  rows.sort((a, b) => a.priority - b.priority);
  const shown = rows.slice(0, 5);
  const sources = Array.from(new Set(rows.map((r) => r.source)));
  const sourceLabel =
    sources.length === 0
      ? "Nothing due. Enjoy it."
      : sources.length === 1
      ? `${rows.length} ${rows.length === 1 ? "thing" : "things"} from ${sources[0]}`
      : `${rows.length} things from ${sources.slice(0, -1).join(", ")} and ${sources[sources.length - 1]}`;

  return (
    <Panel>
      <PanelHead
        icon={BellRing}
        tone="coral"
        title="Needs attention"
        sub={sourceLabel}
        right={rows.length > shown.length ? <span className="dl-chip dl-chip-grey">+{rows.length - shown.length}</span> : undefined}
      />
      <div className="-mt-1 divide-y divide-[var(--dl-line)]">
        {!shown.length && (
          <p className="py-6 text-center text-[13.5px] text-[var(--dl-ink-3)]">
            All caught up across Money, Health, Calendar, and Library.
          </p>
        )}
        <AnimatePresence initial={false}>
          {shown.map((r) => {
            const ink = TONE[r.tone].ink === TONE.ink.ink ? "var(--dl-slate)" : TONE[r.tone].ink;
            return (
              <motion.div
                key={r.id}
                layout
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                className="group flex min-h-[56px] items-center gap-3 rounded-xl px-1.5 py-2 transition-all duration-150 hover:bg-[var(--dl-surface-2)]/70"
              >
                <a
                  href={`#${r.go}`}
                  aria-label={`Open ${r.source}`}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] transition-transform duration-200 group-hover:scale-110"
                  style={{ background: TONE[r.tone].soft, color: ink }}
                >
                  <r.Icon className="h-4 w-4" />
                </a>
                <a
                  href={`#${r.go}`}
                  className="min-w-0 flex-1 transition-transform duration-150 group-hover:translate-x-0.5 hover:text-[var(--dl-primary)]"
                >
                  <span className="block truncate text-[14px] font-medium">{r.title}</span>
                  <span className="block truncate text-[12px] text-[var(--dl-ink-3)]">{r.when}</span>
                </a>
                {r.action ? (
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.05, y: -1 }}
                    whileTap={{ scale: 0.95 }}
                    className="dl-btn dl-btn-sm dl-btn-ghost shrink-0 transition-colors hover:border-[var(--dl-primary)]/40 hover:text-[var(--dl-ink)]"
                    onClick={(e) => {
                      burst(e.clientX, e.clientY, { count: 8, word: cheer() });
                      r.action!.run();
                    }}
                  >
                    <Check className="h-3.5 w-3.5" /> {r.action.label}
                  </motion.button>
                ) : (
                  <a
                    href={`#${r.go}`}
                    className="dl-btn dl-btn-sm dl-btn-ghost shrink-0 transition-colors hover:border-[var(--dl-primary)]/40"
                  >
                    Open
                  </a>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </Panel>
  );
}
