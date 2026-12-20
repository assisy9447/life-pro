"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Activity, BookOpen, CalendarDays, ChevronRight, Cloud, CloudRain, CloudSnow, HeartPulse, House, Landmark, Menu, Moon, MoonStar, NotebookPen, PenLine, Plus, Settings, Sun, Sunrise, Sunset, SunMoon, Sparkles, Trash2, Wallet, X } from "lucide-react";
import DayDial from "./DayDial";
import CommandBar, { type Command } from "./CommandBar";
import LifeRow, { sip } from "./LifeRow";
import { healthStore, healthSummary } from "./data/health";
import { libraryStore, readPages } from "./data/library";
import { CURRENCY, moneyStore, spentToday } from "./data/money";
import { journalStore, journalSummary } from "./data/journal";
import CloseDay, { type DayStat } from "./CloseDay";
import { CountUp, RiseText, Ticker, burst, trail } from "./motion";
import { TONE, fmt, useDay, type DayState } from "./store";
import { toggleTheme, useTheme } from "./theme";
import WeeklyReview, { weeklyReview } from "./WeeklyReview";
import DayScene, { DAY_END, DAY_START, PHASE_HOUR, phaseFor, type Phase, type Weather } from "./DayScene";
import NotesPanel from "./NotesPanel";
import NeedsAttention from "./NeedsAttention";
import QuickCapture, { quickCapture } from "./QuickCapture";
import { startLinks } from "./links";
import { clearAllData } from "./clearData";
import { DayTimeline, FocusCard, HabitBoard, MoodCard, TasksCard, WeekCard } from "./widgets";
import CalendarPage from "./pages/CalendarPage";
import HealthPage from "./pages/HealthPage";
import MoneyPage from "./pages/MoneyPage";
import LibraryPage from "./pages/LibraryPage";
import JournalPage from "./pages/JournalPage";
import LedgerProPage from "./pages/LedgerProPage";
import SettingsPage from "./pages/SettingsPage";
import StravaActivitiesPage from "./pages/StravaActivitiesPage";
import { useAuth } from "../auth/AuthContext";
import PWAInstallButton from "../pwa/PWAInstallButton";

export type View = "today" | "calendar" | "health" | "activities" | "money" | "ledger" | "library" | "journal" | "settings";

const NAV: { id: View; label: string; Icon: typeof House }[] = [
  { id: "today", label: "Today", Icon: House },
  { id: "calendar", label: "Calendar", Icon: CalendarDays },
  { id: "health", label: "Health", Icon: HeartPulse },
  { id: "activities", label: "Activities", Icon: Activity },
  { id: "money", label: "Money", Icon: Wallet },
  { id: "ledger", label: "Ledger Pro", Icon: Landmark },
  { id: "library", label: "Library", Icon: BookOpen },
  { id: "journal", label: "Journal", Icon: PenLine },
  { id: "settings", label: "Settings", Icon: Settings },
];

const MOBILE_PRIMARY_TABS: { id: View; label: string; Icon: typeof House }[] = [
  { id: "today", label: "Today", Icon: House },
  { id: "calendar", label: "Calendar", Icon: CalendarDays },
  { id: "health", label: "Health", Icon: HeartPulse },
  { id: "library", label: "Library", Icon: BookOpen },
];

const MOBILE_MORE_VIEWS: { id: View; label: string; sub: string; Icon: typeof House; tint: string }[] = [
  { id: "activities", label: "Activities", sub: "Strava workouts & routes", Icon: Activity, tint: "#FC4C02" },
  { id: "money", label: "Money", sub: "Spending & budgets", Icon: Wallet, tint: "#d48a00" },
  { id: "ledger", label: "Ledger Pro", sub: "Trading & prop cashflow", Icon: Landmark, tint: "#3b82f6" },
  { id: "journal", label: "Journal", sub: "Notes & daily gratitude", Icon: PenLine, tint: "#e0559b" },
  { id: "settings", label: "Settings", sub: "Account, sync & app install", Icon: Settings, tint: "#64748b" },
];

const PHASES: { id: Phase; Icon: typeof Sun; label: string }[] = [
  { id: "dawn", Icon: Sunrise, label: "Dawn" },
  { id: "day", Icon: Sun, label: "Day" },
  { id: "dusk", Icon: Sunset, label: "Dusk" },
  { id: "night", Icon: Moon, label: "Night" },
];

/** Live clock; ?t=14:30 in the URL pins the time for demos and screenshots. */
function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const pin = new URLSearchParams(window.location.search).get("t");
    const make = () => {
      const d = new Date();
      if (pin && /^\d{1,2}:\d{2}$/.test(pin)) {
        const [hh, mm] = pin.split(":").map(Number);
        d.setHours(hh, mm, 0, 0);
      }
      return d;
    };
    setNow(make());
    const id = setInterval(() => setNow(make()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** HH:MM:SS that ticks every second. */
function LiveClock({ baseMin }: { baseMin: number }) {
  const [sec, setSec] = useState(() => new Date().getSeconds());
  useEffect(() => {
    const id = setInterval(() => setSec(new Date().getSeconds()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span className="tabular-nums">
      {fmt(baseMin)}
      <span className="opacity-60">:{String(sec).padStart(2, "0")}</span>
    </span>
  );
}

const WEATHER: { id: Weather; label: string; temp: number; Icon: typeof Sun }[] = [
  { id: "clear", label: "clear", temp: 14, Icon: Sun },
  { id: "cloudy", label: "cloudy", temp: 11, Icon: Cloud },
  { id: "rain", label: "rain", temp: 9, Icon: CloudRain },
  { id: "snow", label: "snow", temp: -1, Icon: CloudSnow },
];

function firstNameFromUser(user: { displayName?: string | null; email?: string | null } | null, fallback: string): string {
  const full = user?.displayName?.trim();
  if (full) return full.split(/\s+/)[0] ?? full;
  const emailPart = user?.email?.split("@")[0]?.trim();
  if (emailPart) return emailPart.charAt(0).toUpperCase() + emailPart.slice(1);
  return fallback || "Friend";
}

function Today({ s, now, onCloseDay, onClearAll, go }: { s: DayState; now: Date; onCloseDay: () => void; onClearAll: () => void; go: (v: View) => void }) {
  const { user } = useAuth();
  const displayName = firstNameFromUser(user, s.name);
  const [wx, setWx] = useState(0);
  const weather = WEATHER[wx];
  const realMin = now.getHours() * 60 + now.getMinutes();
  const [pinned, setPinned] = useState<Phase | null>(null);
  const [hop, setHop] = useState(0);
  const phase = pinned ?? phaseFor(realMin);
  const sceneMin = pinned ? PHASE_HOUR[pinned] : realMin;
  const dark = phase === "night" || phase === "dusk";
  const day = (now.getDay() + 6) % 7; // Monday = 0

  const hello = realMin < 12 * 60 ? "Good morning" : realMin < 18 * 60 ? "Good afternoon" : "Good evening";
  const left = s.blocks.filter((b) => b.start >= realMin).length;
  const dayPct = Math.round(Math.max(0, Math.min(1, (realMin - DAY_START) / (DAY_END - DAY_START))) * 100);
  const topLeft = s.tasks.filter((t) => t.top && !t.done).length;
  const habitsLeft = s.habits.filter((h) => !h.week[day]).length;
  const evening = realMin >= 18 * 60;
  const reflect = (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
      <MoodCard s={s} />
      <WeekCard s={s} day={day} date={now} />
    </div>
  );

  return (
    <div className="space-y-5 pb-6">
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="dl-light cursor-pointer"
        onMouseMove={(e) => trail(e.clientX, e.clientY)}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          burst(e.clientX, e.clientY, { count: 12, word: hop % 3 === 2 ? "Ring ring!" : undefined });
          setHop((h) => h + 1);
        }}
        title="Tap the scene"
      >
        <DayScene phase={phase} minutes={sceneMin} hop={hop} weather={weather.id} className="min-h-0 sm:min-h-[420px]">
          <div className="flex h-full flex-col gap-4 p-4 sm:gap-6 sm:p-8 lg:flex-row lg:items-center lg:gap-8">
            {/* Left: greeting, the day in three numbers, actions */}
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-[10.5px] font-semibold tracking-[0.16em] text-white/90 uppercase sm:text-[11px]">
                  <span className="dl-live" /> Live · {now.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
                </p>
                <button
                  onClick={() => setWx((w) => (w + 1) % WEATHER.length)}
                  title="Tap to change the weather"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1.5 text-[12px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/25 lg:hidden"
                >
                  <weather.Icon className="h-3.5 w-3.5" />
                  <LiveClock baseMin={realMin} />
                </button>
              </div>
              <h1 className="mt-2.5 text-[clamp(2.25rem,10.5vw,3.15rem)] leading-[0.98] text-white sm:mt-3 sm:text-[60px] lg:text-[68px]" style={{ textShadow: "0 2px 30px rgba(10,16,48,0.3)" }}>
                <RiseText text={`${hello},`} delay={0.1} />
                <br />
                <span className="italic opacity-95">
                  <RiseText text={`${displayName}.`} delay={0.3} />
                </span>
              </h1>
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="mt-2.5 max-w-[420px] text-[13.5px] leading-snug text-white/85 sm:mt-3 sm:text-[14.5px]">
                <Ticker
                  lines={[
                    left ? `${left} ${left === 1 ? "block" : "blocks"} still ahead. The dial shows where each one sits.` : "The plan is done. Anything else is a bonus.",
                    topLeft ? `${topLeft} of your top three to go. You've got this.` : "Top three done. Nicely handled.",
                    "Hover an arc on the dial to see that block.",
                  ]}
                />
              </motion.p>

              <div className="mt-5 grid max-w-[460px] grid-cols-3 gap-2">
                {[
                  { k: "Left", v: left, of: s.blocks.length },
                  { k: "Focus", v: s.focus.done, of: s.focus.goal },
                  { k: "Habits", v: s.habits.length - habitsLeft, of: s.habits.length },
                ].map((x, i) => (
                  <motion.div
                    key={x.k}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.7 + i * 0.08, type: "spring", stiffness: 260, damping: 24 }}
                    whileHover={{ y: -3 }}
                    className="rounded-2xl border border-white/25 bg-white/12 px-3 py-2.5 text-white backdrop-blur-md"
                  >
                    <p className="text-[10.5px] font-semibold tracking-[0.12em] text-white/75 uppercase">{x.k}</p>
                    <p className="mt-0.5 flex items-baseline gap-1">
                      <span className="dl-display text-[28px] leading-none"><CountUp value={x.v} /></span>
                      <span className="text-[12px] text-white/70">/ {x.of}</span>
                    </p>
                    <span className="mt-2 block h-1 overflow-hidden rounded-full bg-white/20">
                      <motion.span className="block h-full rounded-full bg-white" initial={{ width: 0 }} animate={{ width: `${x.of ? (x.v / x.of) * 100 : 0}%` }} transition={{ delay: 0.9 + i * 0.1, duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
                    </span>
                  </motion.div>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-5">
                <button
                  onClick={onCloseDay}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-white px-4 py-2 text-[13px] font-semibold text-[var(--dl-ink)] shadow-lg transition-transform hover:scale-[1.03]"
                >
                  <MoonStar className="h-4 w-4" /> Close the day
                </button>
                <div className="hidden gap-1 rounded-full border border-white/25 bg-white/12 p-1 backdrop-blur-md sm:flex" role="group" aria-label="Sky">
                  {PHASES.map(({ id, Icon, label }) => (
                    <button
                      key={id}
                      onClick={() => setPinned(pinned === id ? null : id)}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-white transition-colors"
                      style={{ background: phase === id ? "rgba(255,255,255,0.95)" : "transparent", color: phase === id ? "var(--dl-ink)" : undefined }}
                      title={id === phaseFor(realMin) ? `${label} (now)` : label}
                      aria-pressed={phase === id}
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Right: clock + the day dial */}
            <div className="flex shrink-0 flex-col items-center gap-2 self-center">
              <button
                onClick={() => setWx((w) => (w + 1) % WEATHER.length)}
                title="Tap to change the weather"
                className="hidden items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1.5 text-[13px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/25 lg:inline-flex"
              >
                <weather.Icon className="h-3.5 w-3.5" />
                <LiveClock baseMin={realMin} />
                <span className="text-white/75">· {weather.temp}° {weather.label}</span>
              </button>
              <div className="hidden sm:block"><DayDial blocks={s.blocks} minutes={sceneMin} size={300} /></div>
              <div className="dl-dial-fluid flex h-[min(248px,66vw)] w-[min(248px,66vw)] items-center justify-center sm:hidden"><DayDial blocks={s.blocks} minutes={sceneMin} size={248} /></div>
            </div>
          </div>
        </DayScene>
      </motion.div>

      {/* Today at a glance: water, steps, reading, money (each tile opens its page) */}
      <LifeRow go={go} />


      {/* Evening: look back first (unfinished tasks, mood), then the rest */}
      {evening && reflect}

      {/* 1 · Plan: when things happen, and what matters most */}
      <DayTimeline s={s} minutes={realMin} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <TasksCard s={s} />
        <FocusCard s={s} />
      </div>

      {/* 2 · Track: the rest of today */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <NeedsAttention now={now} />
        <HabitBoard s={s} day={day} half />
      </div>

      {/* 3 · Reflect */}
      {!evening && reflect}
    </div>
  );
}

export default function Planner() {
  const { user } = useAuth();
  const dark = useTheme() === "dark";
  const s = useDay();
  const now = useClock();
  const [view, setViewState] = useState<View>("today");

  // The page lives in the URL hash so refresh and back work.
  useEffect(() => {
    const read = () => {
      const h = window.location.hash.slice(1) as View;
      setViewState(NAV.some((n) => n.id === h) ? h : "today");
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const setView = (v: View) => {
    if (window.location.hash.slice(1) !== v) window.location.hash = v;
    setViewState(v);
    document.querySelector("main")?.scrollTo({ top: 0 });
  };
  useEffect(() => startLinks(), []);
  const [notesOpen, setNotesOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  // The notes column on wide screens can be hidden; the choice is remembered.
  const [notesShown, setNotesShown] = useState(true);
  useEffect(() => {
    if (localStorage.getItem("dayline_notes_shown") === "0") setNotesShown(false);
  }, []);
  const showNotes = (v: boolean) => {
    setNotesShown(v);
    localStorage.setItem("dayline_notes_shown", v ? "1" : "0");
  };
  const [closeOpen, setCloseOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    if (!clearOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setClearOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clearOpen]);

  if (!s || !now) {
    return (
      <div className="flex h-full items-center justify-center gap-1.5">
        <span className="dl-dot" />
        <span className="dl-dot" style={{ animationDelay: "0.15s" }} />
        <span className="dl-dot" style={{ animationDelay: "0.3s" }} />
      </div>
    );
  }

  const minutes = now.getHours() * 60 + now.getMinutes();
  const day = (now.getDay() + 6) % 7;
  const total = s.tasks.length + s.habits.length;
  const ticked = s.tasks.filter((t) => t.done).length + s.habits.filter((h) => h.week[day]).length;
  const ready = Math.round((ticked / Math.max(1, total)) * 100);

  const commands: Command[] = [
    ...NAV.map((n) => ({ id: `go-${n.id}`, label: n.label, group: "Go to" as const, Icon: n.Icon, run: () => setView(n.id) })),
    { id: "do-add", label: "Quick add anything", hint: "N", group: "Do" as const, Icon: Plus, run: () => quickCapture.open() },
    { id: "do-theme", label: dark ? "Light mode" : "Dark mode", prefixes: ["dark mode", "light mode"], group: "Do" as const, Icon: dark ? Sun : Moon, run: toggleTheme },
    { id: "do-review", label: "Start weekly review", group: "Do" as const, Icon: Sparkles, run: () => weeklyReview.open() },
  ];
  commands.push(
    { id: "close", label: "Close the day", group: "Do", Icon: MoonStar, run: () => setCloseOpen(true) },
    { id: "clear-all", label: "Clear all data (start from 0)", prefixes: ["clear", "wipe", "start over", "zero"], group: "Do", Icon: Trash2, run: () => setClearOpen(true) },
    { id: "sip", label: "Drink a glass of water", hint: "water", group: "Log", Icon: Sparkles, prefixes: ["water", "drink", "sip"], run: () => (sip(), "Glass logged. Stay fresh.") },
    {
      id: "pages",
      label: "Log pages read",
      hint: "log 20 pages",
      group: "Log",
      Icon: BookOpen,
      prefixes: ["log", "read"],
      run: (t) => {
        const n = Number(t.match(/\d+/)?.[0] ?? 10);
        readPages(n);
        return `${n} pages logged`;
      },
    },
    {
      id: "spend",
      label: "Add a spend",
      hint: "spent 12 coffee",
      group: "Log",
      Icon: Wallet,
      prefixes: ["spent", "spend", "paid"],
      run: (t) => {
        const amount = Number(t.match(/\d+(\.\d+)?/)?.[0] ?? 0);
        if (!amount) return "Add an amount, like “spent 12 coffee”";
        const label = t.replace(/^(spent|spend|paid)\s*/i, "").replace(/[$₹€£]?\d+(\.\d+)?/, "").trim() || "Spend";
        const d = new Date();
        moneyStore.update((m) => ({ ...m, spends: [...m.spends, { id: Math.random().toString(36).slice(2, 9), label: label[0].toUpperCase() + label.slice(1), amount, cat: "food", at: fmt(d.getHours() * 60 + d.getMinutes()) }] }));
        return `${CURRENCY}${amount} logged`;
      },
    },
  );
  const hs = healthStore.get();
  const hsum = healthSummary(hs);
  const ls = libraryStore.get();
  const js = journalSummary(journalStore.get());

  const doneBlocks = s.blocks.filter((b) => b.end <= minutes).length;
  const stats: DayStat[] = [
    { label: "Tasks ticked", value: s.tasks.filter((t) => t.done).length, of: s.tasks.length, color: "#7c5cff" },
    { label: "Habits", value: s.habits.filter((h) => h.week[day]).length, of: s.habits.length, color: "#e5486a" },
    { label: "Focus sessions", value: s.focus.done, of: s.focus.goal, color: "#0e9f6e" },
    { label: "Blocks done", value: doneBlocks, of: s.blocks.length, color: "#3451e8" },
    { label: "Water", value: hsum.glasses, of: hsum.glassGoal, unit: "glasses", color: "#1d8fe1" },
    { label: "Steps", value: hsum.steps, of: hsum.stepGoal, color: "#0e9f6e" },
    { label: "Pages read", value: ls.pagesLog?.[ls.pagesLog.length - 1] ?? 0, color: "#7c5cff" },
    { label: `Spent (${CURRENCY})`, value: Math.round(spentToday(moneyStore.get())), color: "#d48a00" },
    { label: "Grateful for", value: js.gratitudeToday, of: 3, color: "#e0559b" },
  ];

  const quickAdd = () => quickCapture.open();

  return (
    <div className="flex h-full">
      {/* Floating icon rail */}
      <aside className="hidden shrink-0 py-4 pl-4 md:flex">
        <div className="flex w-[68px] flex-col items-center gap-1.5 rounded-[26px] py-4" style={{ background: "var(--dl-surface)", boxShadow: "var(--dl-shadow)" }}>
          <button
            onClick={quickAdd}
            title="Quick add (N)"
            aria-label="Quick add"
            className="group/plus mb-3 flex h-11 w-11 items-center justify-center rounded-full text-white shadow-md transition-transform hover:scale-110"
            style={{ background: "var(--dl-primary)" }}
          >
            <Plus className="h-5 w-5 transition-transform duration-300 group-hover/plus:rotate-90" strokeWidth={2.5} />
          </button>
          {NAV.map(({ id, label, Icon }) => {
            const on = view === id;
            return (
              <button
                key={id}
                onClick={() => setView(id)}
                title={label}
                aria-label={label}
                className="group relative flex h-11 w-11 items-center justify-center rounded-2xl transition-colors"
                style={{ color: on ? "var(--dl-primary)" : "var(--dl-ink-3)" }}
              >
                {on && <motion.span layoutId="dl-nav-pill" className="absolute inset-0 rounded-2xl" style={{ background: "var(--dl-primary-soft)" }} transition={{ type: "spring", stiffness: 420, damping: 32 }} />}
                <Icon className="dl-hop-icon relative h-[19px] w-[19px]" />
                <span className="pointer-events-none absolute left-[54px] z-20 -translate-x-1 rounded-lg bg-[var(--dl-solid)] px-2 py-1 text-[11.5px] font-semibold whitespace-nowrap text-white opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-100">
                  {label}
                </span>
              </button>
            );
          })}
          <div className="flex-1" />
          <button onClick={toggleTheme} title={dark ? "Light mode" : "Dark mode"} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} className="flex h-11 w-11 items-center justify-center rounded-2xl text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)]">
            {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
          </button>
          {user && (
            <button
              type="button"
              onClick={() => setView("settings")}
              title={user.displayName || user.email || "Account"}
              aria-label="Open account settings"
              className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border transition-transform hover:scale-105"
              style={{ borderColor: "var(--dl-line)", background: "var(--dl-primary-soft)" }}
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || "Account"}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="text-[12px] font-bold text-[var(--dl-primary)]">
                  {(user.displayName || user.email || "U").charAt(0).toUpperCase()}
                </span>
              )}
            </button>
          )}
          <div className="relative mt-1" title={`${ready}% of today's list ticked`}>
            <svg width="44" height="44" className="-rotate-90" aria-hidden>
              <circle cx="22" cy="22" r="18" fill="none" stroke="var(--dl-line)" strokeWidth="3.5" />
              <circle cx="22" cy="22" r="18" fill="none" stroke="var(--dl-mint)" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={113} strokeDashoffset={113 * (1 - ready / 100)} style={{ transition: "stroke-dashoffset 0.6s ease" }} />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-[12px] font-bold">{ready}</span>
          </div>
        </div>
      </aside>

      {/* Main */}
      <main className="dl-scroll relative min-w-0 flex-1 overflow-y-auto pb-[calc(84px+env(safe-area-inset-bottom))] md:pb-10">
        {/* Compact Apple-style frosted mobile top bar */}
        <header
          className="dl-glass-bar sticky top-0 z-20 flex items-center justify-between border-b px-3.5 pt-[env(safe-area-inset-top)] md:hidden"
        >
          <div className="flex h-12 min-w-0 items-center gap-2.5">
            <img src="/icon.svg" alt="Dayline" className="h-6.5 w-6.5 shrink-0 rounded-[8px] shadow-xs" />
            <span className="truncate text-[16px] font-semibold tracking-tight text-[var(--dl-ink)]">
              {NAV.find((n) => n.id === view)?.label ?? "Dayline"}
            </span>
          </div>
          <div className="flex h-12 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setNotesOpen(true)}
              aria-label="Open notes"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--dl-ink-2)] transition-colors active:bg-[var(--dl-surface-2)]"
            >
              <NotebookPen className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              onClick={quickAdd}
              aria-label="Quick add"
              className="flex h-9 w-9 items-center justify-center rounded-full text-white shadow-sm transition-transform active:scale-95"
              style={{ background: "var(--dl-primary)" }}
            >
              <Plus className="h-[19px] w-[19px]" strokeWidth={2.5} />
            </button>
          </div>
        </header>

        <div className="mx-auto max-w-[1180px] px-3 pt-3 sm:px-6 sm:pt-4">
          {view === "today" && <Today s={s} now={now} onCloseDay={() => setCloseOpen(true)} onClearAll={() => setClearOpen(true)} go={setView} />}
          {view === "calendar" && <CalendarPage now={now} />}
          {view === "health" && <HealthPage now={now} />}
          {view === "activities" && <StravaActivitiesPage now={now} />}
          {view === "money" && <MoneyPage now={now} />}
          {view === "ledger" && <LedgerProPage now={now} />}
          {view === "library" && <LibraryPage />}
          {view === "journal" && <JournalPage now={now} />}
          {view === "settings" && <SettingsPage onClearAll={() => setClearOpen(true)} />}
        </div>
      </main>

      {/* Notes: a column on wide screens (can be hidden), a drawer below that */}
      <AnimatePresence initial={false}>
        {notesShown && (
          <motion.aside
            key="notes"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 370, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 32 }}
            className="hidden shrink-0 overflow-hidden xl:flex"
          >
            <div className="flex w-[370px] shrink-0 py-4 pr-4">
              <div className="flex w-full overflow-hidden rounded-[26px]" style={{ background: "var(--dl-surface)", boxShadow: "var(--dl-shadow)" }}>
                <NotesPanel s={s} minutes={minutes} onCollapse={() => showNotes(false)} />
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      <button
        onClick={() => (window.matchMedia("(min-width: 1280px)").matches ? showNotes(true) : setNotesOpen(true))}
        className={`dl-btn dl-btn-ai fixed right-6 bottom-6 z-10 hidden h-12 rounded-full px-5 shadow-lg md:inline-flex ${notesShown ? "xl:hidden" : ""}`}
      >
        <NotebookPen className="h-4 w-4" /> Notes
      </button>

      <AnimatePresence>
        {notesOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-[2px] xl:hidden"
            onClick={() => setNotesOpen(false)}
          >
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 360, damping: 34 }}
              className="relative flex h-full w-full max-w-[420px] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-2xl"
              style={{ background: "var(--dl-surface)" }}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                onClick={() => setNotesOpen(false)}
                aria-label="Close notes"
                className="absolute top-[max(14px,env(safe-area-inset-top))] right-3 z-10 flex h-9 w-9 items-center justify-center rounded-full text-[var(--dl-ink-2)] hover:bg-[var(--dl-surface-2)]"
              >
                <X className="h-4.5 w-4.5" />
              </button>
              <NotesPanel s={s} minutes={minutes} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <WeeklyReview />
      <QuickCapture />
      <CommandBar open={cmdOpen} setOpen={setCmdOpen} commands={commands} />
      <CloseDay open={closeOpen} onClose={() => setCloseOpen(false)} name={s.name} startMin={minutes} blocks={s.blocks} stats={stats} />

      <AnimatePresence>
        {clearOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setClearOpen(false)}
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="dl-clear-title"
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ type: "spring", stiffness: 360, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[420px] rounded-[26px] border p-6 shadow-2xl"
              style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)", color: "var(--dl-ink)" }}
            >
              <div className="flex items-start justify-between gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl" style={{ background: "var(--dl-coral-soft)", color: "var(--dl-coral)" }}>
                  <Trash2 className="h-5 w-5" />
                </span>
                <button
                  onClick={() => setClearOpen(false)}
                  aria-label="Close"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <h2 id="dl-clear-title" className="dl-display mt-4 text-[30px] leading-tight">
                Start from 0?
              </h2>
              <p className="mt-2 text-[14px] leading-relaxed text-[var(--dl-ink-2)]">
                This clears all tasks, blocks, habits, notes, calendar events, health logs, money records, books, and journal entries so you can begin with a completely blank planner.
              </p>
              <p className="mt-2 text-[12.5px] text-[var(--dl-ink-3)]">
                You can bring back the demo data anytime from the Settings tab.
              </p>
              <div className="mt-6 flex items-center justify-end gap-2">
                <button className="dl-btn dl-btn-ghost" onClick={() => setClearOpen(false)}>
                  Cancel
                </button>
                <button
                  className="dl-btn text-white"
                  style={{ background: "var(--dl-coral)" }}
                  onClick={() => {
                    clearAllData();
                    setClearOpen(false);
                    setView("today");
                  }}
                >
                  <Trash2 className="h-4 w-4" /> Clear all data
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Apple-style slide-up "More" bottom sheet on mobile */}
      <AnimatePresence>
        {moreOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMoreOpen(false)}
            className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 backdrop-blur-[4px] md:hidden"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="More views and actions"
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 360, damping: 34 }}
              onClick={(e) => e.stopPropagation()}
              className="dl-glass-sheet flex max-h-[86dvh] w-full flex-col overflow-hidden rounded-t-[28px] border-t pb-[max(16px,env(safe-area-inset-bottom))] shadow-2xl"
              style={{ color: "var(--dl-ink)" }}
            >
              <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-[var(--dl-line-2)]" />
              <div className="flex items-center justify-between px-5 pt-3 pb-2">
                <h2 className="text-[19px] font-semibold tracking-tight">More</h2>
                <button
                  type="button"
                  onClick={() => setMoreOpen(false)}
                  aria-label="Close menu"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--dl-ink-2)] active:bg-[var(--dl-surface-2)]"
                  style={{ background: "var(--dl-surface-2)" }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="dl-scroll space-y-4 overflow-y-auto px-4 pt-1 pb-2">
                {/* Account card */}
                {user && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      setView("settings");
                    }}
                    className="flex w-full items-center gap-3.5 rounded-[20px] border p-3.5 text-left transition-colors active:scale-[0.99]"
                    style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
                  >
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || "Profile"}
                        referrerPolicy="no-referrer"
                        className="h-11 w-11 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <span
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[16px] font-bold text-white"
                        style={{ background: "var(--dl-primary)" }}
                      >
                        {(user.displayName || user.email || "U").charAt(0).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-semibold text-[var(--dl-ink)]">
                        {user.displayName || "Google User"}
                      </p>
                      <p className="truncate text-[12.5px] text-[var(--dl-ink-3)]">
                        {user.email}
                      </p>
                    </div>
                    <span className="text-[12px] font-semibold text-[var(--dl-primary)]">{ready}%</span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[var(--dl-ink-3)]" />
                  </button>
                )}

                {/* Secondary navigation group */}
                <div
                  className="overflow-hidden rounded-[20px] border divide-y"
                  style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
                >
                  {MOBILE_MORE_VIEWS.map(({ id, label, sub, Icon, tint }) => {
                    const active = view === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setMoreOpen(false);
                          setView(id);
                        }}
                        className="flex min-h-[54px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors active:bg-[var(--dl-surface-2)]"
                        style={{ borderColor: "var(--dl-line)" }}
                      >
                        <span
                          className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-[10px] text-white shadow-xs"
                          style={{ background: tint }}
                        >
                          <Icon className="h-4.5 w-4.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className={`text-[15px] font-medium ${active ? "text-[var(--dl-primary)]" : "text-[var(--dl-ink)]"}`}>
                            {label}
                          </p>
                          <p className="truncate text-[12px] text-[var(--dl-ink-3)]">{sub}</p>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--dl-ink-3)]" />
                      </button>
                    );
                  })}
                </div>

                {/* Quick actions group */}
                <div
                  className="overflow-hidden rounded-[20px] border divide-y"
                  style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      quickAdd();
                    }}
                    className="flex min-h-[50px] w-full items-center gap-3 px-4 py-2.5 text-left active:bg-[var(--dl-surface-2)]"
                    style={{ borderColor: "var(--dl-line)" }}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-white" style={{ background: "var(--dl-primary)" }}>
                      <Plus className="h-4.5 w-4.5" strokeWidth={2.5} />
                    </span>
                    <span className="flex-1 text-[14.5px] font-medium text-[var(--dl-ink)]">Quick add</span>
                    <ChevronRight className="h-4 w-4 text-[var(--dl-ink-3)]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      setNotesOpen(true);
                    }}
                    className="flex min-h-[50px] w-full items-center gap-3 px-4 py-2.5 text-left active:bg-[var(--dl-surface-2)]"
                    style={{ borderColor: "var(--dl-line)" }}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-white" style={{ background: "var(--dl-ai)" }}>
                      <NotebookPen className="h-4 w-4" />
                    </span>
                    <span className="flex-1 text-[14.5px] font-medium text-[var(--dl-ink)]">Daily notes</span>
                    <ChevronRight className="h-4 w-4 text-[var(--dl-ink-3)]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleTheme()}
                    className="flex min-h-[50px] w-full items-center gap-3 px-4 py-2.5 text-left active:bg-[var(--dl-surface-2)]"
                    style={{ borderColor: "var(--dl-line)" }}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-[var(--dl-ink)]" style={{ background: "var(--dl-surface-2)" }}>
                      <SunMoon className="h-4 w-4" />
                    </span>
                    <span className="flex-1 text-[14.5px] font-medium text-[var(--dl-ink)]">
                      {dark ? "Switch to light mode" : "Switch to dark mode"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      setCloseOpen(true);
                    }}
                    className="flex min-h-[50px] w-full items-center gap-3 px-4 py-2.5 text-left active:bg-[var(--dl-surface-2)]"
                    style={{ borderColor: "var(--dl-line)" }}
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-indigo-500/15 text-indigo-500">
                      <MoonStar className="h-4 w-4" />
                    </span>
                    <span className="flex-1 text-[14.5px] font-medium text-[var(--dl-ink)]">Close the day</span>
                    <ChevronRight className="h-4 w-4 text-[var(--dl-ink-3)]" />
                  </button>
                  <PWAInstallButton variant="row" />
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Apple-style translucent 5-item bottom tab bar on phones */}
      <nav
        aria-label="Primary navigation"
        className="dl-glass-bar fixed inset-x-0 bottom-0 z-30 border-t px-2 pt-1 pb-[max(6px,env(safe-area-inset-bottom))] md:hidden"
      >
        <div className="mx-auto grid max-w-[520px] grid-cols-5 items-center gap-1">
          {MOBILE_PRIMARY_TABS.map(({ id, label, Icon }) => {
            const on = view === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setView(id);
                }}
                className="relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 transition-colors"
                style={{ color: on ? "var(--dl-primary)" : "var(--dl-ink-3)" }}
              >
                {on && (
                  <motion.span
                    layoutId="dl-mobile-tab-pill"
                    transition={{ type: "spring", stiffness: 460, damping: 34 }}
                    className="absolute inset-x-2 inset-y-0.5 rounded-2xl"
                    style={{ background: "var(--dl-primary-soft)" }}
                  />
                )}
                <Icon className="relative h-[20px] w-[20px] shrink-0" strokeWidth={on ? 2.3 : 1.9} />
                <span className="relative text-[10.5px] font-semibold tracking-tight leading-none">
                  {label}
                </span>
              </button>
            );
          })}
          {(() => {
            const moreActive = moreOpen || MOBILE_MORE_VIEWS.some((m) => m.id === view);
            return (
              <button
                type="button"
                onClick={() => setMoreOpen((o) => !o)}
                aria-expanded={moreOpen}
                aria-label="More tabs and options"
                className="relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 transition-colors"
                style={{ color: moreActive ? "var(--dl-primary)" : "var(--dl-ink-3)" }}
              >
                {moreActive && (
                  <motion.span
                    layoutId="dl-mobile-tab-pill"
                    transition={{ type: "spring", stiffness: 460, damping: 34 }}
                    className="absolute inset-x-2 inset-y-0.5 rounded-2xl"
                    style={{ background: "var(--dl-primary-soft)" }}
                  />
                )}
                <Menu className="relative h-[20px] w-[20px] shrink-0" strokeWidth={moreActive ? 2.3 : 1.9} />
                <span className="relative text-[10.5px] font-semibold tracking-tight leading-none">
                  More
                </span>
              </button>
            );
          })()}
        </div>
      </nav>
    </div>
  );
}
