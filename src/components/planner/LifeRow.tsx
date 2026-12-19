"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowUpRight, BookOpen, CalendarDays, Droplet, Footprints, Plus, Wallet } from "lucide-react";
import { CountUp, burst, stagger } from "./motion";
import { TONE } from "./store";
import { calendarStore, iso } from "./data/calendar";
import { healthStore, healthSummary } from "./data/health";
import { libraryStore, librarySummary, readPages, hasCover } from "./data/library";
import { CURRENCY, moneyStore, moneySummary } from "./data/money";

type Go = (v: "calendar" | "health" | "library" | "money") => void;

export function sip() {
  const d = new Date();
  healthStore.update((s) => ({
    ...s,
    water: { ...s.water, glasses: Math.min(s.water.goal + 4, s.water.glasses + 1), last: d.getHours() * 60 + d.getMinutes() },
  }));
}

function daysBetween(dateIso: string, now: Date) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = dateIso.split("-").map(Number);
  const target = new Date(y, (m || 1) - 1, d || 1);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

function SmallAction({ tone, onClick, label, children }: { tone: keyof typeof TONE; onClick: (e: React.MouseEvent) => void; label: string; children: React.ReactNode }) {
  return (
    <motion.button
      type="button"
      whileHover={{ scale: 1.09, y: -1 }}
      whileTap={{ scale: 0.94 }}
      onClick={onClick}
      aria-label={label}
      className="flex h-7 shrink-0 items-center gap-0.5 rounded-full px-2 text-[11.5px] font-semibold transition-shadow hover:shadow-md"
      style={{ background: "var(--dl-surface)", color: TONE[tone].ink, boxShadow: "0 1px 3px rgba(14,21,48,0.08)" }}
    >
      {children}
    </motion.button>
  );
}

/** One quick tile: icon + label, a big number, a short line, a bar. All five share this layout. */
function Tile({
  onOpen,
  label,
  className = "",
  icon,
  tone,
  title,
  action,
  value,
  unit,
  sub,
  pct,
  pctLabel,
}: {
  onOpen: () => void;
  label: string;
  className?: string;
  icon: React.ReactNode;
  tone: keyof typeof TONE;
  title: string;
  action?: React.ReactNode;
  value: React.ReactNode;
  unit?: string;
  sub: React.ReactNode;
  pct: number;
  pctLabel?: string;
}) {
  const t = TONE[tone];
  return (
    <motion.div
      variants={stagger.child}
      whileHover={{ y: -4 }}
      transition={{ type: "spring", stiffness: 360, damping: 24 }}
      className={`min-w-0 ${className}`}
    >
      <div
        role="button"
        tabIndex={0}
        aria-label={label}
        onClick={(e) => !(e.target as HTMLElement).closest("button") && onOpen()}
        onKeyDown={(e) => e.key === "Enter" && onOpen()}
        className="dl-card group relative flex h-full cursor-pointer flex-col overflow-hidden p-4 transition-all duration-300 hover:shadow-[0_18px_36px_-20px_rgba(14,21,48,0.45)]"
        style={{
          background: `linear-gradient(150deg, ${t.soft} 0%, ${t.soft} 58%, var(--dl-surface) 130%)`,
          borderColor: `color-mix(in srgb, ${t.ink} 20%, transparent)`,
        }}
      >
        <span
          className="pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full opacity-22 transition-all duration-500 ease-out group-hover:scale-125 group-hover:opacity-35"
          style={{ background: t.ink }}
          aria-hidden
        />
        <span className="pointer-events-none absolute -bottom-12 -left-6 h-24 w-24 rounded-full bg-[var(--dl-veil)] transition-transform duration-500 group-hover:scale-110" aria-hidden />
        <div className="relative flex items-center gap-2.5">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[10px] shadow-sm transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3"
            style={{ background: t.ink, color: "var(--dl-on-tone)" }}
          >
            {icon}
          </span>
          <p className="min-w-0 flex-1 truncate text-[13px] font-semibold" style={{ color: t.ink }}>
            {title}
          </p>
          {action ? (
            action
          ) : (
            <ArrowUpRight
              className="h-3.5 w-3.5 shrink-0 opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-75"
              style={{ color: t.ink }}
              aria-hidden
            />
          )}
        </div>
        <p className="relative mt-3 flex min-w-0 items-baseline gap-1.5">
          <span className="dl-display text-[30px] leading-none text-[var(--dl-ink)] tabular-nums transition-transform duration-200 group-hover:translate-x-0.5">
            {value}
          </span>
          {unit && <span className="truncate text-[12px] text-[var(--dl-ink-2)]">{unit}</span>}
        </p>
        <p className="relative mt-1 truncate text-[12px] text-[var(--dl-ink-2)]">{sub}</p>
        <div className="relative mt-auto pt-3">
          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--dl-tile-track)]">
            <motion.div
              className="h-full rounded-full transition-[filter] duration-200 group-hover:brightness-110"
              style={{ background: t.ink }}
              initial={{ width: 0 }}
              animate={{ width: `${Math.max(0, Math.min(1, pct)) * 100}%` }}
              transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
          {pctLabel && <p className="sr-only">{pctLabel}</p>}
        </div>
      </div>
    </motion.div>
  );
}

/** Five quick tiles that pull today's numbers live from Health, Library, Money, and Calendar. */
export default function LifeRow({ go }: { go: Go }) {
  const hs = healthStore.use();
  const ls = libraryStore.use();
  const ms = moneyStore.use();
  const cs = calendarStore.use();
  const [coverErr, setCoverErr] = useState(false);

  if (!hs || !ls || !ms || !cs) return null;
  const h = healthSummary(hs);
  const l = librarySummary(ls);
  const m = moneySummary(ms);
  const left = Math.round(m.leftToday);

  const spent = Math.max(0, m.dailyBudget - m.leftToday);
  const book = l.current;
  const cover = !coverErr && book && hasCover(book.id) ? `https://smartduke.studio/demo/dayline/covers/${book.id}.webp` : null;

  // Upcoming calendar events (connected live to Calendar tab)
  const now = new Date();
  const todayIso = iso(now);
  const upcoming = cs.events
    .filter((ev) => !ev.done && ev.date >= todayIso)
    .map((ev) => ({ ...ev, days: daysBetween(ev.date, now) }))
    .sort((a, b) => a.days - b.days || (a.start ?? 0) - (b.start ?? 0));
  const nextEv = upcoming[0];
  const afterEv = upcoming[1];
  const evPct = nextEv ? Math.max(0.08, Math.min(1, 1 - nextEv.days / 30)) : 0;

  return (
    <div className="@container">
      <motion.div
        variants={stagger.parent}
        initial="hidden"
        animate="show"
        className="grid grid-cols-2 gap-3 @xl:gap-4 @4xl:grid-cols-5"
      >
        <Tile
          onOpen={() => go("health")}
          label="Water, open Health"
          icon={<Droplet className="h-4 w-4" />}
          tone="sky"
          title="Water"
          action={
            <SmallAction
              tone="sky"
              onClick={(e) => {
                sip();
                burst(e.clientX, e.clientY, { count: 8, word: h.glasses + 1 >= h.glassGoal ? "Hydrated!" : undefined });
              }}
              label="Drink a glass"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
            </SmallAction>
          }
          value={<CountUp value={h.glasses} />}
          unit={`/ ${h.glassGoal} glasses`}
          sub={h.glasses >= h.glassGoal ? "Goal reached" : `${h.glassGoal - h.glasses} more to go`}
          pct={h.glasses / Math.max(1, h.glassGoal)}
        />

        <Tile
          onOpen={() => go("health")}
          label="Steps, open Health"
          icon={<Footprints className="h-4 w-4" />}
          tone="green"
          title="Steps"
          value={<CountUp value={h.steps} />}
          unit={`/ ${(h.stepGoal / 1000).toFixed(0)}k`}
          sub={
            h.steps >= h.stepGoal
              ? "Goal reached"
              : `${(h.stepGoal - h.steps).toLocaleString("en-IN")} to your ${h.stepGoal.toLocaleString("en-IN")} goal`
          }
          pct={h.steps / Math.max(1, h.stepGoal)}
        />

        <Tile
          onOpen={() => go("library")}
          label="Reading, open Library"
          icon={
            cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={cover}
                alt=""
                onError={() => setCoverErr(true)}
                className="h-full w-full rounded-[10px] object-cover"
                draggable={false}
              />
            ) : (
              <BookOpen className="h-4 w-4" />
            )
          }
          tone="violet"
          title="Reading"
          action={
            book && (
              <SmallAction
                tone="violet"
                onClick={(e) => {
                  readPages(10);
                  burst(e.clientX, e.clientY, { count: 8, word: "+10 pages" });
                }}
                label="Log 10 pages"
              >
                +10
              </SmallAction>
            )
          }
          value={book ? <><CountUp value={Math.round((book.page / Math.max(1, book.pages)) * 100)} />%</> : "—"}
          unit={book ? `p. ${book.page}/${book.pages}` : ""}
          sub={book ? book.title : "Pick your next book"}
          pct={book ? book.page / Math.max(1, book.pages) : 0}
        />

        <Tile
          onOpen={() => go("money")}
          label="Spending, open Money"
          icon={<Wallet className="h-4 w-4" />}
          tone={left < 0 ? "coral" : "sun"}
          title="Left today"
          value={
            <>
              {left < 0 ? "−" : ""}
              {CURRENCY}
              <CountUp value={Math.abs(left)} />
            </>
          }
          unit={`of ${CURRENCY}${Math.round(m.dailyBudget).toLocaleString("en-IN")}`}
          sub={m.nextBill ? `${m.nextBill.name} due ${m.nextBill.days === 0 ? "today" : `in ${m.nextBill.days}d`}` : "No bills due"}
          pct={spent / Math.max(1, m.dailyBudget)}
        />

        <Tile
          className="col-span-2 @4xl:col-span-1"
          onOpen={() => go("calendar")}
          label="Coming up, open Calendar"
          icon={<CalendarDays className="h-4 w-4" />}
          tone="coral"
          title="Coming up"
          value={
            nextEv ? (
              nextEv.days === 0 ? (
                "Today"
              ) : (
                <>
                  <CountUp value={nextEv.days} />
                  <span className="text-[20px]">d</span>
                </>
              )
            ) : (
              "—"
            )
          }
          unit={nextEv ? `to ${nextEv.title.length > 16 ? `${nextEv.title.slice(0, 15)}…` : nextEv.title}` : ""}
          sub={
            afterEv
              ? `${afterEv.title} in ${afterEv.days === 0 ? "today" : `${afterEv.days}d`}`
              : nextEv?.where
              ? nextEv.where
              : "Nothing upcoming"
          }
          pct={evPct}
        />
      </motion.div>
    </div>
  );
}
