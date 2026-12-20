"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, ArrowUp, Check, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { CountUp, RiseText } from "../motion";
import {
  DEFAULT_WIDGETS,
  healthStore,
  normalizeHealth,
  sleepHours,
  WIDGET_META,
  type WidgetCategory,
  type WidgetId,
  type WidgetMeta,
} from "../data/health";
import {
  BodyCompositionWidget,
  DailyActivityWidget,
  EnergyScoreWidget,
  FoodWidget,
  GymWidget,
  HeartRateWidget,
  MedsWidget,
  SleepWidget,
  StepsWidget,
  StressWidget,
  VitalsWidget,
  WaterWidget,
} from "./HealthWidgets";
import GoogleHealthConnect from "./GoogleHealthConnect";
import HealthConnectWebhookCard from "./HealthConnectWebhookCard";

const CATEGORIES: { id: "all" | WidgetCategory; label: string }[] = [
  { id: "all", label: "All widgets" },
  { id: "activity", label: "Activity" },
  { id: "vitals", label: "Vitals" },
  { id: "wellness", label: "Wellness" },
];

function MiniRing({
  pct,
  color,
  label,
  value,
  onClick,
}: {
  pct: number;
  color: string;
  label: string;
  value: string;
  onClick?: () => void;
}) {
  const clamped = Math.max(0, Math.min(1, pct));
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <motion.button
      type="button"
      onClick={onClick}
      whileHover={{ y: -3, scale: 1.06 }}
      whileTap={{ scale: 0.96 }}
      transition={{ type: "spring", stiffness: 360, damping: 24 }}
      title={`${label}: ${value}`}
      className="group flex flex-col items-center gap-1 focus:outline-none"
    >
      <div className="relative flex h-12 w-12 items-center justify-center">
        <svg viewBox="0 0 44 44" className="h-12 w-12 -rotate-90" aria-hidden>
          <circle
            cx="22"
            cy="22"
            r={r}
            fill="none"
            stroke="var(--dl-surface-2)"
            strokeWidth="4.2"
          />
          <motion.circle
            cx="22"
            cy="22"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeDasharray={c}
            initial={{ strokeDashoffset: c }}
            animate={{ strokeDashoffset: c * (1 - clamped) }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="transition-[filter] duration-200 group-hover:drop-shadow-[0_0_6px_rgba(255,255,255,0.35)]"
          />
        </svg>
        <span
          className="absolute h-2 w-2 rounded-full transition-transform duration-200 group-hover:scale-125"
          style={{ background: color }}
        />
      </div>
      <span className="text-[11px] font-semibold leading-none tabular-nums text-[var(--dl-ink-2)] transition-colors group-hover:text-[var(--dl-ink)]">
        {value}
      </span>
    </motion.button>
  );
}

function spanClass(span: WidgetMeta["span"]) {
  switch (span) {
    case "full":
      return "lg:col-span-6";
    case "twoThird":
      return "lg:col-span-4";
    case "third":
      return "lg:col-span-2";
    case "half":
    default:
      return "lg:col-span-3";
  }
}

export default function HealthPage({ now }: { now: Date }) {
  const raw = healthStore.use() ?? healthStore.get();
  const h = normalizeHealth(raw);
  const [cat, setCat] = useState<"all" | WidgetCategory>("all");
  const [managing, setManaging] = useState(false);

  const hasSleep = h.sleep.nights.some((n) => n > 0);
  const slept = hasSleep ? sleepHours(h.sleep.bed, h.sleep.wake) : 0;

  const waterGoal = Math.max(1, h.water.goal);
  const stepGoal = Math.max(1, h.steps.goal);
  const setTotal = h.workout.exercises.reduce((s, e) => s + e.sets, 0);
  const setDone = h.workout.exercises.reduce((s, e) => s + Math.min(e.done, e.sets), 0);

  const waterPct = Math.min(1, h.water.glasses / waterGoal);
  const stepPct = Math.min(1, h.steps.today / stepGoal);
  const gymPct = setTotal > 0 ? Math.min(1, setDone / setTotal) : 0;
  const sleepPct = hasSleep ? Math.min(1, slept / 8) : 0;

  const ringsAvgPct = Math.round(((waterPct + stepPct + gymPct + sleepPct) / 4) * 100);

  const validIds = new Set(WIDGET_META.map((m) => m.id));
  const activeIds = h.widgets.filter((id) => validIds.has(id));
  const orderedMeta = activeIds
    .map((id) => WIDGET_META.find((m) => m.id === id)!)
    .filter((m) => cat === "all" || m.category === cat);

  const toggleWidget = (id: WidgetId) => {
    healthStore.update((prev) => {
      const cur = normalizeHealth(prev);
      const exists = cur.widgets.includes(id);
      if (exists && cur.widgets.length === 1) return cur;
      return {
        ...cur,
        widgets: exists ? cur.widgets.filter((x) => x !== id) : [...cur.widgets, id],
      };
    });
  };

  const moveWidget = (id: WidgetId, dir: -1 | 1) => {
    healthStore.update((prev) => {
      const cur = normalizeHealth(prev);
      const list = [...cur.widgets];
      const idx = list.indexOf(id);
      const next = idx + dir;
      if (idx === -1 || next < 0 || next >= list.length) return cur;
      [list[idx], list[next]] = [list[next], list[idx]];
      return { ...cur, widgets: list };
    });
  };

  const resetWidgets = () => {
    healthStore.update((prev) => ({ ...normalizeHealth(prev), widgets: DEFAULT_WIDGETS }));
  };

  const jumpToWidget = (id: WidgetId) => {
    if (!activeIds.includes(id)) return;
    const el = document.getElementById(`health-widget-${id}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const renderWidget = (id: WidgetId) => {
    switch (id) {
      case "water":
        return <WaterWidget h={h} now={now} />;
      case "gym":
        return <GymWidget h={h} now={now} />;
      case "steps":
        return <StepsWidget h={h} now={now} />;
      case "sleep":
        return <SleepWidget h={h} />;
      case "energy":
        return <EnergyScoreWidget h={h} />;
      case "activity":
        return <DailyActivityWidget h={h} now={now} />;
      case "heartRate":
        return <HeartRateWidget h={h} />;
      case "stress":
        return <StressWidget h={h} />;
      case "vitals":
        return <VitalsWidget h={h} now={now} />;
      case "food":
        return <FoodWidget h={h} now={now} />;
      case "body":
        return <BodyCompositionWidget h={h} />;
      case "meds":
        return <MedsWidget h={h} />;
    }
  };

  const stepsShort =
    h.steps.today >= 1000
      ? `${(Math.round(h.steps.today / 100) / 10).toFixed(1)}k`
      : `${h.steps.today}`;

  return (
    <div className="space-y-5 pb-8">
      {/* Minimal Editorial Header */}
      <motion.header
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="flex flex-col gap-5 pt-1 lg:flex-row lg:items-end lg:justify-between"
      >
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[var(--dl-ink-3)] uppercase">
            Health
          </p>
          <h1 className="dl-display mt-1.5 text-[38px] leading-[1.02] tracking-[-0.02em] text-[var(--dl-ink)] sm:text-[48px]">
            <RiseText text="Look after you, today" />
          </h1>
          <p className="mt-2 max-w-[540px] text-[13.5px] leading-relaxed text-[var(--dl-ink-3)]">
            Water, a workout, a walk, a good night and a full plate. Every ring fills as you go.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3.5 sm:gap-4 lg:shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3.5">
            <MiniRing
              pct={waterPct}
              color="#38bdf8"
              label="Water"
              value={`${h.water.glasses}/${waterGoal}`}
              onClick={() => jumpToWidget("water")}
            />
            <MiniRing
              pct={stepPct}
              color="#10b981"
              label="Steps"
              value={stepsShort}
              onClick={() => jumpToWidget("steps")}
            />
            <MiniRing
              pct={gymPct}
              color="#f43f5e"
              label="Gym sets"
              value={`${setDone}/${setTotal}`}
              onClick={() => jumpToWidget("gym")}
            />
            <MiniRing
              pct={sleepPct}
              color="#8b5cf6"
              label="Sleep"
              value={`${slept.toFixed(1).replace(/\.0$/, "")}h`}
              onClick={() => jumpToWidget("sleep")}
            />
          </div>

          <motion.div
            whileHover={{ y: -2, scale: 1.02 }}
            transition={{ type: "spring", stiffness: 360, damping: 26 }}
            className="flex min-w-[116px] flex-col items-center justify-center rounded-2xl border px-4 py-2.5 text-center transition-shadow hover:shadow-md"
            style={{
              background: "var(--dl-surface)",
              borderColor: "var(--dl-line)",
            }}
          >
            <p className="dl-display text-[24px] leading-none font-semibold tabular-nums text-[var(--dl-ink)]">
              <CountUp value={ringsAvgPct} />%
            </p>
            <p className="mt-1 text-[11px] font-medium whitespace-nowrap text-[var(--dl-ink-3)]">
              of today&apos;s rings
            </p>
          </motion.div>
        </div>
      </motion.header>

      {/* Google Health API (health.googleapis.com) real OAuth sync bar */}
      <GoogleHealthConnect />

      {/* Health Connect Webhook (mcnaveen/health-connect-webhook) connection option */}
      <HealthConnectWebhookCard />

      {/* Active Widgets Grid (6-column layout for 1/3 + 2/3 top row and 1/2 pairs) */}
      {orderedMeta.length === 0 ? (
        <div
          className="rounded-[24px] border p-10 text-center"
          style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
        >
          <p className="dl-display text-[26px] text-[var(--dl-ink-2)]">No widgets in this category</p>
          <p className="mt-1 text-[13.5px] text-[var(--dl-ink-3)]">
            Open Manage widgets to turn cards back on.
          </p>
          <button onClick={() => setManaging(true)} className="dl-btn dl-btn-sm dl-btn-primary mt-4">
            <SlidersHorizontal className="h-3.5 w-3.5" /> Manage widgets
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-6">
          {orderedMeta.map((m) => (
            <div
              key={m.id}
              id={`health-widget-${m.id}`}
              className={`min-w-0 transition-transform duration-200 hover:-translate-y-0.5 ${spanClass(m.span)}`}
            >
              {renderWidget(m.id)}
            </div>
          ))}
        </div>
      )}

      {/* Samsung Health widget options bar (filter & customizer) */}
      <div
        className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5"
        style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
      >
        <div
          className="flex flex-wrap items-center gap-1 rounded-full p-1"
          style={{ background: "var(--dl-surface-2)" }}
          role="tablist"
          aria-label="Health widget categories"
        >
          {CATEGORIES.map((c) => {
            const on = cat === c.id;
            return (
              <button
                key={c.id}
                role="tab"
                aria-selected={on}
                onClick={() => setCat(c.id)}
                className="relative h-8 rounded-full px-3.5 text-[12.5px] font-semibold whitespace-nowrap transition-colors"
                style={{
                  background: on ? "var(--dl-surface)" : "transparent",
                  color: on ? "var(--dl-ink)" : "var(--dl-ink-3)",
                  boxShadow: on ? "0 1px 3px rgba(14,21,48,0.08)" : undefined,
                }}
              >
                {c.label}
              </button>
            );
          })}
        </div>

        <button
          onClick={() => setManaging((v) => !v)}
          className="dl-btn dl-btn-sm whitespace-nowrap"
          style={{
            background: managing ? "var(--dl-primary)" : "var(--dl-surface-2)",
            color: managing ? "#fff" : "var(--dl-ink)",
            border: managing ? "none" : "1px solid var(--dl-line)",
          }}
        >
          {managing ? <X className="h-3.5 w-3.5" /> : <SlidersHorizontal className="h-3.5 w-3.5" />}
          {managing ? "Done" : `Manage widgets (${activeIds.length}/${WIDGET_META.length})`}
        </button>
      </div>

      {/* Widget customizer panel */}
      <AnimatePresence initial={false}>
        {managing && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div
              className="rounded-[24px] border p-4 sm:p-5"
              style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold">Customize Health widgets</h2>
                  <p className="text-[12.5px] text-[var(--dl-ink-3)]">
                    Toggle cards on or off and reorder how they appear on your dashboard.
                  </p>
                </div>
                <button onClick={resetWidgets} className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap">
                  <RotateCcw className="h-3.5 w-3.5" /> Default layout
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  ...activeIds.map((id) => WIDGET_META.find((m) => m.id === id)!),
                  ...WIDGET_META.filter((m) => !activeIds.includes(m.id)),
                ].map((m) => {
                  const on = activeIds.includes(m.id);
                  const idx = activeIds.indexOf(m.id);
                  return (
                    <div
                      key={m.id}
                      className="flex items-center gap-2.5 rounded-2xl border p-3 transition-colors hover:border-[var(--dl-primary)]/40"
                      style={{
                        borderColor: on
                          ? "color-mix(in srgb, var(--dl-primary) 35%, transparent)"
                          : "var(--dl-line)",
                        background: on ? "var(--dl-surface-2)" : "transparent",
                      }}
                    >
                      <button
                        onClick={() => toggleWidget(m.id)}
                        className="dl-check shrink-0"
                        data-on={on}
                        aria-label={on ? `Hide ${m.title}` : `Show ${m.title}`}
                      >
                        {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-semibold">{m.title}</p>
                        <p className="truncate text-[11.5px] text-[var(--dl-ink-3)]">{m.desc}</p>
                      </div>
                      {on && (
                        <div className="flex shrink-0 flex-col gap-0.5">
                          <button
                            onClick={() => moveWidget(m.id, -1)}
                            disabled={idx <= 0}
                            aria-label={`Move ${m.title} up`}
                            className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface)] hover:text-[var(--dl-ink)] disabled:opacity-25"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => moveWidget(m.id, 1)}
                            disabled={idx >= activeIds.length - 1}
                            aria-label={`Move ${m.title} down`}
                            className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface)] hover:text-[var(--dl-ink)] disabled:opacity-25"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
