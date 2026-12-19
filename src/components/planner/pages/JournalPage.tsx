"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Flame,
  PenLine,
  Plus,
  Search,
  Smile,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Eyebrow, Panel, PanelHead } from "../ui";
import { CountUp, RiseText, burst } from "../motion";
import { uid, update as updateDay, useDay } from "../store";
import {
  iso,
  journalStore,
  journalSummary,
  MOOD_COLOR,
  MOOD_SOFT,
  MOOD_WORDS,
} from "../data/journal";

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function JournalPage({ now }: { now: Date }) {
  const j = journalStore.use() ?? journalStore.get();
  const dayState = useDay();
  const todayKey = iso(now);
  const summary = journalSummary(j, now);

  const todayLog = j.days[todayKey] ?? { mood: dayState?.mood ?? 4, grat: ["", "", ""] };
  const gratLines = [0, 1, 2].map((i) => todayLog.grat[i] ?? "");

  const [entryTitle, setEntryTitle] = useState("");
  const [entryText, setEntryText] = useState("");
  const [entryMood, setEntryMood] = useState(dayState?.mood ?? 4);
  const [entryTags, setEntryTags] = useState("");
  const [search, setSearch] = useState("");
  const [activePixel, setActivePixel] = useState<string | null>(todayKey);

  const setMoodToday = (m: number, e: React.MouseEvent) => {
    if (m >= 4) burst(e.clientX, e.clientY, { count: m === 5 ? 18 : 10 });
    updateDay((s) => ({ ...s, mood: m }));
    journalStore.update((s) => ({
      ...s,
      days: {
        ...s.days,
        [todayKey]: { mood: m, grat: s.days[todayKey]?.grat ?? ["", "", ""] },
      },
    }));
  };

  const setGratLine = (idx: number, val: string) => {
    journalStore.update((s) => {
      const prev = s.days[todayKey] ?? { mood: dayState?.mood ?? 4, grat: ["", "", ""] };
      const next = [0, 1, 2].map((i) => (i === idx ? val : prev.grat[i] ?? ""));
      return {
        ...s,
        days: { ...s.days, [todayKey]: { ...prev, grat: next } },
      };
    });
  };

  const saveEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryTitle.trim() && !entryText.trim()) return;
    const tags = entryTags
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    journalStore.update((s) => ({
      ...s,
      entries: [
        {
          id: uid(),
          date: todayKey,
          title: entryTitle.trim() || "Untitled note",
          text: entryText.trim(),
          mood: entryMood,
          tags,
        },
        ...s.entries,
      ],
    }));
    burst(window.innerWidth / 2, window.innerHeight / 2, { count: 14, word: "Saved!" });
    setEntryTitle("");
    setEntryText("");
    setEntryTags("");
  };

  // Last 30 days mood bars
  const last30 = useMemo(() => {
    return Array.from({ length: 30 }, (_, i) => {
      const d = new Date(now);
      d.setDate(now.getDate() - 29 + i);
      const k = iso(d);
      const m = k === todayKey ? dayState?.mood ?? j.days[k]?.mood : j.days[k]?.mood;
      return { key: k, m: m ?? 0, label: d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) };
    });
  }, [j.days, now, todayKey, dayState?.mood]);

  // Mood distribution across the year
  const dist = useMemo(() => {
    const counts = [0, 0, 0, 0, 0];
    Object.values(j.days).forEach((d) => {
      if (d.mood >= 1 && d.mood <= 5) counts[d.mood - 1]++;
    });
    return counts;
  }, [j.days]);
  const totalLogged = dist.reduce((a, b) => a + b, 0);

  // Year in pixels grid (12 months x 31 days)
  const year = now.getFullYear();
  const daysInMonth = (m: number) => new Date(year, m + 1, 0).getDate();

  const pixelLog = activePixel ? j.days[activePixel] : undefined;

  const filteredEntries = j.entries.filter((e) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      e.title.toLowerCase().includes(q) ||
      e.text.toLowerCase().includes(q) ||
      e.tags.some((t) => t.includes(q))
    );
  });

  const dow = (now.getDay() + 6) % 7;
  const focusSessions = j.focusWeek.map((v, i) => (i === dow ? dayState?.focus.done ?? v : v));
  const maxFocus = Math.max(5, ...focusSessions);

  return (
    <div className="space-y-5 pb-6">
      {/* Hero */}
      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        className="dl-light relative overflow-hidden rounded-[28px] p-5 text-white sm:p-8"
        style={{ background: "linear-gradient(125deg, #d63f7c 0%, #7c5cff 52%, #3451e8 100%)" }}
      >
        <span className="pointer-events-none absolute -top-16 -right-12 h-56 w-56 rounded-full bg-white/15" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-white/85 uppercase">
              <PenLine className="h-3.5 w-3.5" /> Journal &amp; Mood
            </p>
            <h1 className="mt-2 text-[42px] leading-[0.98] sm:text-[54px]">
              <RiseText text="Pause & notice." />
            </h1>
            <p className="mt-2 max-w-[460px] text-[14px] text-white/90">
              Write three good things, check your mood, and look back across the whole year in pixels. Writing today automatically ticks your Journal habit.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:min-w-[330px]">
            {[
              { k: "Streak", v: summary.streak, unit: "d" },
              { k: "Entries", v: j.entries.length },
              { k: "Logged", v: totalLogged },
            ].map((x) => (
              <div key={x.k} className="rounded-2xl border border-white/25 bg-white/15 px-3.5 py-2.5 backdrop-blur-md">
                <p className="text-[10.5px] font-semibold tracking-[0.1em] text-white/80 uppercase">{x.k}</p>
                <p className="dl-display mt-0.5 text-[28px] leading-none tabular-nums">
                  <CountUp value={x.v} />
                  {x.unit && <span className="text-[14px] text-white/75">{x.unit}</span>}
                </p>
              </div>
            ))}
          </div>
        </div>
      </motion.div>

      {/* Three Good Things + New Entry */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
        <Panel>
          <PanelHead
            icon={Smile}
            tone="pink"
            title="Three good things"
            sub={`Today's gratitude · ${summary.gratitudeToday}/3 written`}
            right={
              <span className="dl-chip dl-chip-coral">
                <Flame className="h-3 w-3" /> {summary.streak}d streak
              </span>
            }
          />
          <Eyebrow>Mood today</Eyebrow>
          <div className="mb-5 grid grid-cols-5 gap-1.5 rounded-2xl bg-[var(--dl-surface-2)] p-1">
            {MOOD_WORDS.map((w, i) => {
              const m = i + 1;
              const on = (dayState?.mood ?? todayLog.mood) === m;
              return (
                <button
                  key={w}
                  onClick={(e) => setMoodToday(m, e)}
                  className="flex h-11 flex-col items-center justify-center rounded-xl text-[11.5px] font-semibold transition-all"
                  style={{
                    background: on ? MOOD_COLOR[i] : "transparent",
                    color: on ? "#fff" : "var(--dl-ink-2)",
                  }}
                >
                  {w}
                </button>
              );
            })}
          </div>
          <div className="space-y-2.5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-2.5">
                <span className="dl-display w-5 text-center text-[22px] text-[var(--dl-ink-3)]">{i + 1}</span>
                <input
                  className="dl-input h-10 flex-1"
                  placeholder={
                    i === 0
                      ? "Something small that went right…"
                      : i === 1
                        ? "Someone who made you smile…"
                        : "A moment worth keeping…"
                  }
                  value={gratLines[i]}
                  onChange={(e) => setGratLine(i, e.target.value)}
                />
              </div>
            ))}
          </div>
        </Panel>

        <Panel>
          <PanelHead icon={PenLine} tone="violet" title="Write an entry" sub="Saved privately in your browser" />
          <form onSubmit={saveEntry} className="flex flex-1 flex-col gap-3">
            <input
              className="dl-input h-10"
              placeholder="Title…"
              value={entryTitle}
              onChange={(e) => setEntryTitle(e.target.value)}
            />
            <textarea
              className="dl-input min-h-[120px] flex-1 resize-none py-2.5"
              placeholder="What's on your mind today?"
              value={entryText}
              onChange={(e) => setEntryText(e.target.value)}
            />
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex gap-1">
                {MOOD_WORDS.map((w, i) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setEntryMood(i + 1)}
                    className="h-7 w-7 rounded-full transition-transform hover:scale-110"
                    style={{
                      background: MOOD_COLOR[i],
                      outline: entryMood === i + 1 ? "2px solid var(--dl-ink)" : undefined,
                      outlineOffset: 2,
                      opacity: entryMood === i + 1 ? 1 : 0.45,
                    }}
                    title={w}
                  />
                ))}
              </div>
              <input
                className="dl-input h-9 min-w-[120px] flex-1 text-[13px]"
                placeholder="Tags (comma separated)"
                value={entryTags}
                onChange={(e) => setEntryTags(e.target.value)}
              />
              <button className="dl-btn dl-btn-sm dl-btn-primary h-9 px-4" disabled={!entryTitle.trim() && !entryText.trim()}>
                <Plus className="h-3.5 w-3.5" /> Save entry
              </button>
            </div>
          </form>
        </Panel>
      </div>

      {/* Mood chart + Focus this week */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel>
          <PanelHead icon={Smile} tone="blue" title="Mood · last 30 days" sub={`${totalLogged} days recorded in ${year}`} />
          <div className="flex h-[130px] items-end gap-1">
            {last30.map((d) => (
              <div key={d.key} className="flex h-full flex-1 flex-col items-center justify-end">
                <span
                  className="w-full rounded-t-[5px] transition-all"
                  style={{
                    height: d.m ? `${(d.m / 5) * 100}%` : "6%",
                    background: d.m ? MOOD_COLOR[d.m - 1] : "var(--dl-track)",
                  }}
                  title={`${d.label}: ${d.m ? MOOD_WORDS[d.m - 1] : "No entry"}`}
                />
              </div>
            ))}
          </div>
          <div className="mt-5 grid grid-cols-5 gap-2">
            {MOOD_WORDS.map((w, i) => (
              <div key={w} className="rounded-xl p-2 text-center" style={{ background: MOOD_SOFT[i] }}>
                <p className="text-[11px] font-semibold" style={{ color: MOOD_COLOR[i] }}>{w}</p>
                <p className="dl-display text-[20px] leading-tight text-[#0e1530] tabular-nums">{dist[i]}</p>
              </div>
            ))}
          </div>
        </Panel>

        <Panel>
          <PanelHead icon={Sparkles} tone="green" title="Focus sessions this week" sub="Live today + earlier days" />
          <div className="flex min-h-[160px] flex-1 items-end gap-2">
            {focusSessions.map((v, i) => (
              <div key={WEEK[i]} className="flex h-full flex-1 flex-col items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[var(--dl-ink-3)] tabular-nums">{v}</span>
                <div className="relative flex w-full flex-1 items-end rounded-xl bg-[var(--dl-track)]">
                  <motion.span
                    initial={{ height: 0 }}
                    animate={{ height: `${Math.min(100, (v / maxFocus) * 100)}%` }}
                    className="w-full rounded-xl"
                    style={{ background: i === dow ? "#0e9f6e" : "#8cd7be" }}
                  />
                </div>
                <span className={`text-[11px] font-semibold ${i === dow ? "text-[#0e9f6e]" : "text-[var(--dl-ink-3)]"}`}>{WEEK[i][0]}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* Year in Pixels */}
      <Panel>
        <PanelHead
          icon={Sparkles}
          tone="sun"
          title={`Year in pixels · ${year}`}
          sub={activePixel ? `${activePixel}: ${pixelLog ? MOOD_WORDS[pixelLog.mood - 1] : "No entry"}` : "Tap any day to peek at its mood and gratitude"}
        />
        <div className="dl-hscroll overflow-x-auto pb-2">
          <div className="min-w-[540px]">
            <div className="mb-1 grid grid-cols-[26px_repeat(31,minmax(0,1fr))] gap-[3px]">
              <span />
              {Array.from({ length: 31 }, (_, d) => (
                <span key={d} className="text-center text-[9px] text-[var(--dl-ink-3)] tabular-nums">
                  {(d + 1) % 5 === 0 || d === 0 ? d + 1 : ""}
                </span>
              ))}
            </div>
            {MONTHS.map((mLabel, mi) => {
              const dim = daysInMonth(mi);
              return (
                <div key={mi} className="mb-[3px] grid grid-cols-[26px_repeat(31,minmax(0,1fr))] items-center gap-[3px]">
                  <span className="text-[10.5px] font-bold text-[var(--dl-ink-3)]">{mLabel}</span>
                  {Array.from({ length: 31 }, (_, di) => {
                    if (di >= dim) return <span key={di} />;
                    const key = `${year}-${String(mi + 1).padStart(2, "0")}-${String(di + 1).padStart(2, "0")}`;
                    const log = j.days[key];
                    const selected = activePixel === key;
                    return (
                      <button
                        key={di}
                        onClick={() => setActivePixel(key)}
                        className="aspect-square rounded-[4px] transition-transform hover:scale-125"
                        style={{
                          background: log ? MOOD_COLOR[log.mood - 1] : "var(--dl-track)",
                          outline: selected ? "2px solid var(--dl-ink)" : undefined,
                          outlineOffset: 1,
                        }}
                        title={`${key}${log ? ` · ${MOOD_WORDS[log.mood - 1]}` : ""}`}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>

        {activePixel && pixelLog && (
          <div className="mt-4 rounded-2xl bg-[var(--dl-surface-2)] p-4">
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full" style={{ background: MOOD_COLOR[pixelLog.mood - 1] }} />
              <span className="text-[13px] font-semibold">{activePixel} · {MOOD_WORDS[pixelLog.mood - 1]}</span>
            </div>
            {pixelLog.grat.filter(Boolean).length > 0 && (
              <ul className="mt-2 space-y-1 text-[13px] text-[var(--dl-ink-2)]">
                {pixelLog.grat.filter(Boolean).map((line, i) => (
                  <li key={i}>• {line}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Panel>

      {/* Past entries */}
      <Panel>
        <PanelHead
          icon={PenLine}
          tone="blue"
          title="Recent entries"
          sub={`${filteredEntries.length} shown`}
          right={
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--dl-ink-3)]" />
              <input
                className="dl-input h-8 w-40 !pl-8 text-[12.5px] sm:w-52"
                placeholder="Search entries…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          }
        />
        <div className="divide-y divide-[var(--dl-line)]">
          {filteredEntries.length === 0 && (
            <p className="py-8 text-center text-[13.5px] text-[var(--dl-ink-3)]">
              {search.trim() ? "No entries match your search." : "No journal entries yet. Write your first one above."}
            </p>
          )}
          {filteredEntries.map((en) => (
            <div key={en.id} className="group py-4 first:pt-1">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: MOOD_COLOR[en.mood - 1] ?? "#3451e8" }} />
                    <p className="dl-display text-[23px] leading-tight">{en.title}</p>
                  </div>
                  <p className="mt-0.5 text-[12px] text-[var(--dl-ink-3)]">
                    {en.date} · {MOOD_WORDS[en.mood - 1] ?? "Okay"}
                  </p>
                </div>
                <button
                  aria-label="Delete entry"
                  onClick={() => journalStore.update((s) => ({ ...s, entries: s.entries.filter((x) => x.id !== en.id) }))}
                  className="opacity-0 transition-opacity group-hover:opacity-100"
                >
                  <Trash2 className="h-4 w-4 text-[var(--dl-ink-3)] hover:text-[var(--dl-coral)]" />
                </button>
              </div>
              <p className="mt-2 text-[14px] leading-relaxed text-[var(--dl-ink-2)]">{en.text}</p>
              {en.tags.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {en.tags.map((t) => (
                    <span key={t} className="dl-chip dl-chip-grey">#{t}</span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
