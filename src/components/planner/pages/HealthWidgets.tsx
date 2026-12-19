"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  Bike,
  Check,
  Clock,
  Droplet,
  Dumbbell,
  Flame,
  Footprints,
  Heart,
  HeartPulse,
  Minus,
  Moon,
  PersonStanding,
  Pill,
  Plus,
  RotateCcw,
  Scale,
  ShoppingBasket,
  Trash2,
  Utensils,
  Waves,
  Wind,
  Zap,
} from "lucide-react";
import { Eyebrow, Meter, Panel, PanelHead, Select } from "../ui";
import { burst, cheer } from "../motion";
import { fmt, uid } from "../store";
import {
  bmiLabel,
  bpCategory,
  computeBmi,
  computeEnergyScore,
  computeSleepScore,
  healthStore,
  normalizeHealth,
  PLATE_GOAL,
  sleepHours,
  stressLabel,
  type FoodEntry,
  type HealthState,
  type Muscle,
  type WorkoutType,
} from "../data/health";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const ROW_BADGE_COLORS = ["#7c5cff", "#f5a700", "#1d8fe1", "#0e9f6e", "#5f78ff", "#e5486a"];

const MUSCLE_META: { id: Muscle; label: string; color: string }[] = [
  { id: "shoulders", label: "Shoulders", color: "#f5a700" },
  { id: "chest", label: "Chest", color: "#e5486a" },
  { id: "arms", label: "Arms", color: "#8a6bff" },
  { id: "core", label: "Core", color: "#0fbf83" },
  { id: "back", label: "Upper back", color: "#4aaef5" },
  { id: "legs", label: "Legs", color: "#768bff" },
];

const PLATE_META: { key: keyof typeof PLATE_GOAL; label: string; color: string; bg: string }[] = [
  { key: "veg", label: "Vegetables", color: "#0fbf83", bg: "rgba(15,191,131,0.18)" },
  { key: "protein", label: "Protein", color: "#e5486a", bg: "rgba(229,72,106,0.18)" },
  { key: "grains", label: "Grains", color: "#f5a700", bg: "rgba(245,167,0,0.18)" },
  { key: "fruit", label: "Fruit", color: "#8a6bff", bg: "rgba(138,107,255,0.18)" },
];

const QUICK_WORKOUTS: { type: WorkoutType; label: string; mins: number; kcal: number; steps: number; color: string; Icon: typeof Activity }[] = [
  { type: "run", label: "Run", mins: 30, kcal: 310, steps: 3800, color: "#0e9f6e", Icon: Footprints },
  { type: "walk", label: "Walk", mins: 25, kcal: 115, steps: 2600, color: "#1d8fe1", Icon: Activity },
  { type: "cycle", label: "Cycle", mins: 35, kcal: 280, steps: 0, color: "#3451e8", Icon: Bike },
  { type: "swim", label: "Swim", mins: 30, kcal: 290, steps: 0, color: "#06b6d4", Icon: Waves },
  { type: "yoga", label: "Yoga", mins: 25, kcal: 95, steps: 0, color: "#7c5cff", Icon: PersonStanding },
  { type: "strength", label: "Strength", mins: 40, kcal: 240, steps: 0, color: "#e5486a", Icon: Dumbbell },
];

const hhmm = (d: Date) => fmt(d.getHours() * 60 + d.getMinutes());

function patchHealth(fn: (s: HealthState) => HealthState) {
  healthStore.update((raw) => fn(normalizeHealth(raw)));
}

/* ── 1. Water Bottle (exact screenshot style) ────────────────────── */
export function WaterWidget({ h, now }: { h: HealthState; now: Date }) {
  const goal = Math.max(1, h.water.goal);
  const pct = Math.min(1, h.water.glasses / goal);
  const ml = h.water.glasses * 250;
  const yWater = 202 - pct * 140;

  const adjustWater = (delta: number, e?: React.MouseEvent) => {
    if (delta > 0 && e) {
      burst(e.clientX, e.clientY, {
        count: h.water.glasses + delta >= goal ? 18 : 10,
        word: h.water.glasses + delta === goal ? "Hydrated!" : "+250 ml",
      });
    }
    const mins = now.getHours() * 60 + now.getMinutes();
    patchHealth((s) => ({
      ...s,
      water: {
        ...s.water,
        glasses: Math.max(0, Math.min(goal + 4, s.water.glasses + delta)),
        last: delta > 0 ? mins : s.water.last,
      },
    }));
  };

  return (
    <Panel>
      <PanelHead
        icon={Droplet}
        tone="sky"
        title="Water"
        sub={`${h.water.glasses} of ${goal} glasses`}
        right={
          <button
            className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap"
            onClick={() => adjustWater(-1)}
            disabled={h.water.glasses <= 0}
          >
            <RotateCcw className="h-3 w-3" /> Undo
          </button>
        }
      />

      <div className="flex flex-1 flex-col items-center justify-center py-2">
        {/* Speech bubble */}
        <motion.div
          animate={{ y: [0, -3, 0] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
          className="relative mb-2 self-end rounded-full px-3.5 py-1.5 text-[11.5px] font-semibold text-white shadow-sm sm:mr-3"
          style={{ background: h.water.glasses >= goal ? "#0e9f6e" : "#2f80ed" }}
        >
          {h.water.glasses >= goal ? "Goal reached!" : "Time for a glass"}
        </motion.div>

        {/* Tappable glass water bottle */}
        <button
          onClick={(e) => adjustWater(1, e)}
          aria-label="Drink a glass of water"
          className="group relative cursor-pointer transition-transform duration-300 ease-out hover:-translate-y-1.5 hover:scale-[1.03] active:scale-[0.98]"
        >
          <svg viewBox="0 0 140 230" className="h-[228px] w-[140px]">
            <defs>
              <clipPath id="dl-bottle-clip">
                <path d="M46 42 L46 60 Q28 72 28 96 L28 194 Q28 212 46 212 L94 212 Q112 212 112 194 L112 96 Q112 72 94 60 L94 42 Z" />
              </clipPath>
              <linearGradient id="dl-water-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#65d0ff" />
                <stop offset="100%" stopColor="#1d8fe1" />
              </linearGradient>
            </defs>

            {/* Bottle cap */}
            <rect x="48" y="14" width="44" height="18" rx="6" fill="#3466f6" />
            <rect x="52" y="18" width="36" height="4" rx="2" fill="#82aaff" opacity="0.6" />
            <rect x="46" y="32" width="48" height="10" rx="3" fill="var(--dl-line-2)" />

            {/* Glass body bg */}
            <path
              d="M46 42 L46 60 Q28 72 28 96 L28 194 Q28 212 46 212 L94 212 Q112 212 112 194 L112 96 Q112 72 94 60 L94 42 Z"
              fill="var(--dl-glass)"
              stroke="var(--dl-line-2)"
              strokeWidth="4"
            />

            {/* Liquid + bubbles */}
            <g clipPath="url(#dl-bottle-clip)">
              {pct > 0 && (
                <>
                  <rect x="16" y={yWater + 5} width="110" height="200" fill="url(#dl-water-grad)" />
                  <path
                    className="dl-wave"
                    d={`M-90 ${yWater} Q-67 ${yWater - 7} -45 ${yWater} T0 ${yWater} T45 ${yWater} T90 ${yWater} T135 ${yWater} T180 ${yWater} L180 220 L-90 220 Z`}
                    fill="#6bd4ff"
                    opacity="0.85"
                  />
                  {[46, 68, 86, 58].map((bx, i) => (
                    <circle
                      key={i}
                      cx={bx}
                      cy={205 - i * 8}
                      r={i % 2 === 0 ? 3 : 2}
                      fill="#fff"
                      opacity="0.65"
                      className="dl-bubble"
                      style={{ animationDelay: `${i * 0.55}s` }}
                    />
                  ))}
                </>
              )}
            </g>

            {/* Graduation ticks */}
            {[86, 108, 130, 152, 174, 194].map((ty, i) => (
              <line
                key={ty}
                x1={i % 2 === 0 ? 92 : 98}
                y1={ty}
                x2={106}
                y2={ty}
                stroke="var(--dl-ink-3)"
                strokeWidth="1.5"
                strokeLinecap="round"
                opacity="0.65"
              />
            ))}

            {/* Glass reflection */}
            <path d="M40 94 V188" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity="0.28" />

            {/* ml readout centered in bottle */}
            <text
              x="70"
              y="146"
              textAnchor="middle"
              fontSize="24"
              className="dl-display tabular-nums"
              fill={pct > 0.48 ? "#0b0f1e" : "var(--dl-ink)"}
              style={{ fontWeight: 600 }}
            >
              {ml} ml
            </text>
          </svg>
        </button>

        {/* 8 droplet indicators */}
        <div className="mt-4 flex items-center gap-1.5">
          {Array.from({ length: goal }, (_, i) => {
            const on = i < h.water.glasses;
            return (
              <button
                key={i}
                onClick={(e) => adjustWater(i + 1 - h.water.glasses, e)}
                aria-label={`Set water to ${i + 1} glasses`}
                className="transition-transform duration-150 hover:scale-125"
              >
                <Droplet
                  className="h-4 w-4"
                  fill={on ? "#2ea8ff" : "var(--dl-track)"}
                  color={on ? "#2ea8ff" : "var(--dl-line-2)"}
                />
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[11.5px] text-[var(--dl-ink-3)]">
          {h.water.last ? `Last glass ${fmt(h.water.last)} · tap the bottle for another` : "Tap the bottle to log your first glass"}
        </p>
      </div>
    </Panel>
  );
}

/* ── 2. Gym & Muscle Map (exact screenshot style + quick workouts) ─ */
export function GymWidget({ h, now }: { h: HealthState; now: Date }) {
  const dow = (now.getDay() + 6) % 7;
  const [hoverMuscle, setHoverMuscle] = useState<Muscle | null>(null);
  const [restSec, setRestSec] = useState<number | null>(null);
  const [addingEx, setAddingEx] = useState(false);
  const [exName, setExName] = useState("");
  const [exSets, setExSets] = useState("3");
  const [exReps, setExReps] = useState("10 reps");
  const [exMuscles, setExMuscles] = useState<Muscle[]>(["chest"]);

  useEffect(() => {
    if (restSec == null) return;
    if (restSec <= 0) {
      setRestSec(null);
      return;
    }
    const id = setTimeout(() => setRestSec((s) => (s != null ? s - 1 : null)), 1000);
    return () => clearTimeout(id);
  }, [restSec]);

  const totalSets = h.workout.exercises.reduce((n, e) => n + e.sets, 0);
  const doneSets = h.workout.exercises.reduce((n, e) => n + Math.min(e.done, e.sets), 0);

  const trainedMap: Partial<Record<Muscle, string[]>> = { ...h.trainedThisWeek };
  h.workout.exercises.forEach((ex) => {
    if (ex.done > 0) {
      ex.muscles.forEach((m) => {
        const list = trainedMap[m] ?? [];
        if (!list.includes("Today")) trainedMap[m] = [...list, "Today"];
      });
    }
  });

  const mColor = (m: Muscle) => {
    const meta = MUSCLE_META.find((x) => x.id === m)!;
    const trained = (trainedMap[m]?.length ?? 0) > 0;
    if (!trained) return "var(--dl-track)";
    return meta.color;
  };

  const mOpacity = (m: Muscle) => {
    if (!hoverMuscle) return 1;
    return hoverMuscle === m ? 1 : 0.28;
  };

  const toggleSet = (exId: string, setIdx: number, e: React.MouseEvent) => {
    patchHealth((s) => ({
      ...s,
      workout: {
        ...s.workout,
        exercises: s.workout.exercises.map((ex) => {
          if (ex.id !== exId) return ex;
          const next = setIdx + 1 === ex.done ? setIdx : setIdx + 1;
          if (next === ex.sets && ex.done < ex.sets) {
            burst(e.clientX, e.clientY, { count: 14, word: cheer() });
          }
          if (next > ex.done) setRestSec(60);
          return { ...ex, done: next };
        }),
      },
    }));
  };

  const addExercise = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = exName.trim();
    if (!clean) return;
    const sets = Math.max(1, Math.min(12, Number(exSets) || 3));
    const muscles: Muscle[] = exMuscles.length > 0 ? exMuscles : ["core"];
    patchHealth((s) => ({
      ...s,
      workout: {
        ...s.workout,
        exercises: [
          ...s.workout.exercises,
          { id: uid(), name: clean, sets, reps: exReps.trim() || "10 reps", done: 0, muscles },
        ],
      },
    }));
    setExName("");
    setExSets("3");
    setExReps("10 reps");
    setAddingEx(false);
  };

  const removeExercise = (exId: string) => {
    patchHealth((s) => ({
      ...s,
      workout: {
        ...s.workout,
        exercises: s.workout.exercises.filter((x) => x.id !== exId),
      },
    }));
  };

  const toggleMusclePick = (m: Muscle) => {
    setExMuscles((prev) =>
      prev.includes(m) ? (prev.length > 1 ? prev.filter((x) => x !== m) : prev) : [...prev, m]
    );
  };

  const quickLog = (w: (typeof QUICK_WORKOUTS)[number], e: React.MouseEvent) => {
    burst(e.clientX, e.clientY, { count: 14, word: `+${w.mins}m` });
    patchHealth((s) => {
      const nextSteps = s.steps.today + w.steps;
      const week = [...s.steps.week];
      week[dow] = nextSteps;
      return {
        ...s,
        steps: { ...s.steps, today: nextSteps, week },
        activity: {
          ...s.activity,
          activeMin: s.activity.activeMin + w.mins,
          calories: s.activity.calories + w.kcal,
        },
        recentWorkouts: [
          { id: uid(), type: w.type, name: `${w.label} session`, minutes: w.mins, calories: w.kcal, at: hhmm(now) },
          ...s.recentWorkouts,
        ],
      };
    });
  };

  const hoverMeta = hoverMuscle ? MUSCLE_META.find((x) => x.id === hoverMuscle) : null;
  const hoverDays = hoverMuscle ? trainedMap[hoverMuscle] : undefined;

  return (
    <Panel>
      <PanelHead
        icon={Dumbbell}
        tone="coral"
        title="Gym"
        sub={`${h.workout.name} · ${doneSets} of ${totalSets} sets`}
        right={
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAddingEx((v) => !v)}
              className="dl-btn dl-btn-sm whitespace-nowrap"
              style={{
                background: addingEx ? "var(--dl-coral)" : "var(--dl-surface-2)",
                color: addingEx ? "#fff" : "var(--dl-ink)",
                border: addingEx ? "none" : "1px solid var(--dl-line)",
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              {addingEx ? "Cancel" : "Add workout"}
            </button>
            <button
              type="button"
              onClick={() => setRestSec((s) => (s == null ? 60 : null))}
              title={restSec != null ? `Resting: ${restSec}s left (tap to stop)` : "Start 60s rest timer"}
              aria-label={restSec != null ? `Rest timer ${restSec} seconds left. Tap to cancel.` : "Start 60 second rest timer"}
              aria-pressed={restSec != null}
              className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-all active:scale-95"
              style={{
                background: restSec != null ? "var(--dl-coral-soft)" : "var(--dl-surface)",
                borderColor: restSec != null ? "var(--dl-coral)" : "var(--dl-line)",
                color: restSec != null ? "var(--dl-coral)" : "var(--dl-ink-2)",
              }}
            >
              {restSec != null ? (
                <>
                  <svg className="pointer-events-none absolute inset-0 h-full w-full -rotate-90" viewBox="0 0 32 32" aria-hidden>
                    <circle
                      cx="16"
                      cy="16"
                      r="14"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 14}
                      strokeDashoffset={2 * Math.PI * 14 * (1 - restSec / 60)}
                      style={{ transition: "stroke-dashoffset 0.9s linear" }}
                    />
                  </svg>
                  <span className="relative text-[11px] font-bold leading-none tabular-nums">
                    {restSec}
                  </span>
                </>
              ) : (
                <Clock className="h-4 w-4" />
              )}
            </button>
          </div>
        }
      />

      <Meter pct={totalSets > 0 ? doneSets / totalSets : 0} tone="coral" height={6} className="mb-4" />

      {addingEx && (
        <motion.form
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          onSubmit={addExercise}
          className="mb-4 rounded-2xl border p-3.5"
          style={{ background: "var(--dl-surface-2)", borderColor: "var(--dl-line)" }}
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1.5fr_76px_1fr_auto]">
            <input
              className="dl-input h-9"
              placeholder="Exercise name (e.g. Bench press)…"
              value={exName}
              onChange={(e) => setExName(e.target.value)}
              autoFocus
            />
            <input
              type="number"
              min="1"
              max="12"
              className="dl-input h-9 tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              placeholder="Sets"
              value={exSets}
              onChange={(e) => setExSets(e.target.value)}
              aria-label="Sets"
            />
            <input
              className="dl-input h-9"
              placeholder="Reps / weight (e.g. 10 × 12 kg)"
              value={exReps}
              onChange={(e) => setExReps(e.target.value)}
              aria-label="Reps"
            />
            <button
              type="submit"
              disabled={!exName.trim()}
              className="dl-btn dl-btn-sm h-9 px-4 text-white"
              style={{ background: "#e5486a" }}
            >
              Add
            </button>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[10.5px] font-semibold tracking-[0.12em] text-[var(--dl-ink-3)] uppercase">
              Muscles
            </span>
            {MUSCLE_META.map((m) => {
              const on = exMuscles.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleMusclePick(m.id)}
                  className="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-all"
                  style={{
                    background: on ? `${m.color}30` : "transparent",
                    borderColor: on ? m.color : "var(--dl-line)",
                    color: on ? m.color : "var(--dl-ink-3)",
                  }}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </motion.form>
      )}

      <div className="grid flex-1 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.5fr)_215px]">
        {/* Exercise checklist */}
        <div className="flex flex-col">
          <div className="divide-y divide-[var(--dl-line)]">
            {h.workout.exercises.length === 0 && (
              <p className="py-10 text-center text-[13.5px] text-[var(--dl-ink-3)]">
                No exercises in today&apos;s plan yet. Click Add workout to start.
              </p>
            )}
            {h.workout.exercises.map((ex, i) => {
              const allDone = ex.done >= ex.sets && ex.sets > 0;
              const badgeHex = ROW_BADGE_COLORS[i % ROW_BADGE_COLORS.length];
              return (
                <div key={ex.id} className="group/ex dl-row flex flex-wrap items-center justify-between gap-3 rounded-xl px-1 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[12px] font-bold"
                      style={{
                        background: allDone ? `${badgeHex}30` : `${badgeHex}20`,
                        color: badgeHex,
                      }}
                    >
                      {allDone ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className={`truncate text-[14px] font-semibold ${allDone ? "opacity-75" : ""}`}>{ex.name}</p>
                      <p className="truncate text-[11.5px] text-[var(--dl-ink-3)]">
                        {ex.sets} × {ex.reps} · {ex.muscles.map((m) => m[0].toUpperCase() + m.slice(1)).join(", ")}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {Array.from({ length: ex.sets }, (_, idx) => {
                      const on = idx < ex.done;
                      return (
                        <button
                          key={idx}
                          onClick={(e) => toggleSet(ex.id, idx, e)}
                          className="flex h-8 w-8 items-center justify-center rounded-full border text-[11.5px] font-bold transition-all duration-150 hover:scale-110"
                          style={{
                            background: on ? (i === 1 ? "#f5a700" : "#ff6c86") : "transparent",
                            borderColor: on ? "transparent" : "var(--dl-line-2)",
                            color: on ? "#0b0f1e" : "var(--dl-ink-2)",
                          }}
                        >
                          {on ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : idx + 1}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => removeExercise(ex.id)}
                      aria-label={`Remove ${ex.name}`}
                      title={`Remove ${ex.name}`}
                      className="ml-0.5 flex h-7 w-7 items-center justify-center rounded-full text-[var(--dl-ink-3)] opacity-0 transition-opacity group-hover/ex:opacity-100 hover:bg-[var(--dl-coral-soft)] hover:text-[var(--dl-coral)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Samsung Health quick workout buttons */}
          <div className="mt-auto border-t border-[var(--dl-line)] pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[10.5px] font-semibold tracking-[0.12em] text-[var(--dl-ink-3)] uppercase">Quick log</span>
              {QUICK_WORKOUTS.map((w) => (
                <button
                  key={w.type}
                  onClick={(e) => quickLog(w, e)}
                  className="inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition-all duration-150 hover:-translate-y-0.5"
                  style={{ borderColor: "var(--dl-line)", background: "var(--dl-surface-2)", color: "var(--dl-ink)" }}
                >
                  <w.Icon className="h-3 w-3" style={{ color: w.color }} />
                  {w.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Muscle silhouette panel */}
        <div className="flex flex-col items-center justify-between rounded-[20px] p-4" style={{ background: "var(--dl-surface-2)" }}>
          <span className="text-[10px] font-semibold tracking-[0.16em] text-[var(--dl-ink-3)] uppercase">This week</span>

          <svg viewBox="0 0 180 225" className="my-1 h-[190px] w-auto" aria-label="Interactive muscle map">
            {/* Head */}
            <circle cx="90" cy="24" r="16" fill="var(--dl-line-2)" />
            {/* Neck */}
            <rect x="82" y="38" width="16" height="10" rx="4" fill="var(--dl-line-2)" />
            {/* Torso base */}
            <rect x="61" y="47" width="58" height="84" rx="14" fill="var(--dl-track)" stroke="var(--dl-line-2)" strokeWidth="1.5" />

            {/* Shoulders */}
            <g
              className="cursor-pointer transition-opacity duration-200"
              opacity={mOpacity("shoulders")}
              onMouseEnter={() => setHoverMuscle("shoulders")}
              onMouseLeave={() => setHoverMuscle(null)}
            >
              <ellipse cx="52" cy="58" rx="14" ry="12" fill={mColor("shoulders")} />
              <ellipse cx="128" cy="58" rx="14" ry="12" fill={mColor("shoulders")} />
            </g>

            {/* Chest */}
            <g
              className="cursor-pointer transition-opacity duration-200"
              opacity={mOpacity("chest")}
              onMouseEnter={() => setHoverMuscle("chest")}
              onMouseLeave={() => setHoverMuscle(null)}
            >
              <rect x="64" y="51" width="24" height="24" rx="8" fill={mColor("chest")} />
              <rect x="92" y="51" width="24" height="24" rx="8" fill={mColor("chest")} />
            </g>

            {/* Upper back (side wings) */}
            <g
              className="cursor-pointer transition-opacity duration-200"
              opacity={mOpacity("back")}
              onMouseEnter={() => setHoverMuscle("back")}
              onMouseLeave={() => setHoverMuscle(null)}
            >
              <path d="M58 76 L68 78 L68 112 L58 106 Z" fill={mColor("back")} />
              <path d="M122 76 L112 78 L112 112 L122 106 Z" fill={mColor("back")} />
            </g>

            {/* Arms */}
            <g
              className="cursor-pointer transition-opacity duration-200"
              opacity={mOpacity("arms")}
              onMouseEnter={() => setHoverMuscle("arms")}
              onMouseLeave={() => setHoverMuscle(null)}
            >
              <rect x="33" y="69" width="16" height="58" rx="8" fill={mColor("arms")} />
              <rect x="131" y="69" width="16" height="58" rx="8" fill={mColor("arms")} />
            </g>

            {/* Core */}
            <g
              className="cursor-pointer transition-opacity duration-200"
              opacity={mOpacity("core")}
              onMouseEnter={() => setHoverMuscle("core")}
              onMouseLeave={() => setHoverMuscle(null)}
            >
              <rect x="72" y="79" width="36" height="44" rx="8" fill={mColor("core")} />
              <line x1="90" y1="81" x2="90" y2="121" stroke="var(--dl-surface-2)" strokeWidth="2" opacity="0.6" />
              <line x1="74" y1="95" x2="106" y2="95" stroke="var(--dl-surface-2)" strokeWidth="2" opacity="0.6" />
              <line x1="74" y1="109" x2="106" y2="109" stroke="var(--dl-surface-2)" strokeWidth="2" opacity="0.6" />
            </g>

            {/* Legs */}
            <g
              className="cursor-pointer transition-opacity duration-200"
              opacity={mOpacity("legs")}
              onMouseEnter={() => setHoverMuscle("legs")}
              onMouseLeave={() => setHoverMuscle(null)}
            >
              <rect x="64" y="136" width="22" height="74" rx="10" fill={mColor("legs")} />
              <rect x="94" y="136" width="22" height="74" rx="10" fill={mColor("legs")} />
            </g>
          </svg>

          <div className="flex flex-wrap justify-center gap-1">
            {MUSCLE_META.map((m) => (
              <button
                key={m.id}
                onMouseEnter={() => setHoverMuscle(m.id)}
                onMouseLeave={() => setHoverMuscle(null)}
                className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition-transform hover:scale-105"
                style={{ background: `${m.color}26`, color: m.color }}
              >
                {m.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-center text-[10.5px] text-[var(--dl-ink-3)]">
            {hoverMeta
              ? `${hoverMeta.label} · ${hoverDays?.length ? hoverDays.join(", ") : "Rested"}`
              : "Hover a muscle to see when"}
          </p>
        </div>
      </div>
    </Panel>
  );
}

/* ── 3. Steps Trail with Lighthouse & Rounded 7-day Bars ─────────── */
export function StepsWidget({ h, now }: { h: HealthState; now: Date }) {
  const dow = (now.getDay() + 6) % 7;
  const goal = Math.max(1, h.steps.goal);
  const pct = Math.max(0, Math.min(1, h.steps.today / goal));
  const maxStep = Math.max(goal * 1.15, ...h.steps.week, 1000);
  const lighthouseSteps = Math.round(goal * 0.75);
  const toLighthouse = Math.max(0, lighthouseSteps - h.steps.today);
  const toGoal = Math.max(0, goal - h.steps.today);

  // Trail SVG curve coordinate approximation
  const trailPts = [
    { x: 18, y: 108 },
    { x: 110, y: 66 },
    { x: 205, y: 80 },
    { x: 300, y: 98 },
    { x: 390, y: 58 },
    { x: 472, y: 40 },
  ];
  const interp = (t: number) => {
    const f = Math.max(0, Math.min(1, t)) * (trailPts.length - 1);
    const i = Math.min(trailPts.length - 2, Math.floor(f));
    const u = f - i;
    return {
      x: trailPts[i].x + (trailPts[i + 1].x - trailPts[i].x) * u,
      y: trailPts[i].y + (trailPts[i + 1].y - trailPts[i].y) * u,
    };
  };
  const walker = interp(pct);

  const logWalk = (delta: number, e?: React.MouseEvent) => {
    if (delta > 0 && e && h.steps.today + delta >= goal && h.steps.today < goal) {
      burst(e.clientX, e.clientY, { count: 20, word: "Step goal!" });
    } else if (delta > 0 && e) {
      burst(e.clientX, e.clientY, { count: 10, word: `+${delta}` });
    }
    patchHealth((s) => {
      const today = Math.max(0, s.steps.today + delta);
      const week = [...s.steps.week];
      week[dow] = today;
      return {
        ...s,
        steps: { ...s.steps, today, week },
        activity: {
          ...s.activity,
          activeMin: s.activity.activeMin + (delta > 0 ? Math.round(delta / 85) : 0),
          calories: s.activity.calories + (delta > 0 ? Math.round(delta * 0.04) : 0),
        },
      };
    });
  };

  return (
    <Panel>
      <PanelHead
        icon={Footprints}
        tone="green"
        title="Steps"
        sub={
          toGoal === 0
            ? "Daily goal reached!"
            : `${toLighthouse > 0 ? `${toLighthouse.toLocaleString()} more to the lighthouse · ` : ""}${toGoal.toLocaleString()} to your ${goal.toLocaleString()} goal`
        }
        right={
          <button className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap" onClick={(e) => logWalk(1000, e)}>
            <Plus className="h-3.5 w-3.5" /> Log a walk
          </button>
        }
      />

      <p className="mb-3 flex items-baseline gap-2">
        <span className="dl-display text-[36px] leading-none tabular-nums">{h.steps.today.toLocaleString()}</span>
        <span className="text-[13px] text-[var(--dl-ink-3)] tabular-nums">/ {goal.toLocaleString()} steps</span>
      </p>

      {/* Scenic curved hill trail SVG */}
      <div
        className="mb-5 overflow-hidden rounded-[20px] border p-2"
        style={{ background: "linear-gradient(180deg, rgba(16,42,46,0.92) 0%, rgba(16,28,36,0.98) 100%)", borderColor: "rgba(255,255,255,0.06)" }}
      >
        <svg viewBox="0 0 500 130" className="h-[124px] w-full">
          {/* Rolling dark hills */}
          <path d="M0 130 L0 88 Q90 36 180 78 T360 66 Q430 42 500 58 L500 130 Z" fill="#183f3d" opacity="0.65" />
          <path d="M0 130 L0 105 Q100 58 210 92 T420 52 L500 42 L500 130 Z" fill="#112c32" />

          {/* Dashed trail */}
          <path d="M18 108 C75 78 135 58 205 80 C265 98 330 104 390 58 C425 46 450 42 472 40" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="4" strokeDasharray="6 6" strokeLinecap="round" />

          {/* Completed glow trail */}
          <path
            d="M18 108 C75 78 135 58 205 80 C265 98 330 104 390 58 C425 46 450 42 472 40"
            fill="none"
            stroke="#16d690"
            strokeWidth="4.5"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${pct * 100} 100`}
          />

          {/* Little House at start */}
          <g transform="translate(86, 46)">
            <rect x="0" y="10" width="22" height="16" rx="2" fill="#f5e9d3" />
            <path d="M-4 11 L11 0 L26 11 Z" fill="#e56b4d" />
            <rect x="8" y="16" width="6" height="10" fill="#7c4f2b" />
          </g>

          {/* Tree */}
          <g transform="translate(190, 50)">
            <rect x="5" y="16" width="4" height="10" fill="#6d4c41" />
            <circle cx="7" cy="12" r="9" fill="#2cc38e" />
          </g>

          {/* Lighthouse */}
          <g transform="translate(362, 22)">
            <path d="M5 42 L9 10 L17 10 L21 42 Z" fill="#f4f6fb" />
            <rect x="8" y="20" width="10" height="6" fill="#e5486a" />
            <rect x="7" y="30" width="12" height="6" fill="#e5486a" />
            <rect x="9" y="5" width="8" height="5" rx="1" fill="#ffd966" />
            <path d="M6 5 L13 0 L20 5 Z" fill="#e5486a" />
          </g>

          {/* Finish Flag */}
          <g transform="translate(468, 18)">
            <line x1="2" y1="0" x2="2" y2="24" stroke="#ffd966" strokeWidth="2.5" />
            <path d="M2 2 L16 7 L2 12 Z" fill="#ffd966" />
          </g>

          {/* Animated Walker */}
          <g transform={`translate(${walker.x}, ${walker.y})`} className="transition-transform duration-500 ease-out">
            <circle cx="0" cy="-22" r="5" fill="#ffd1a9" />
            <line x1="0" y1="-17" x2="0" y2="-6" stroke="#4ade80" strokeWidth="4" strokeLinecap="round" />
            <line x1="0" y1="-6" x2="-5" y2="2" stroke="#8ab4f8" strokeWidth="3" strokeLinecap="round" />
            <line x1="0" y1="-6" x2="5" y2="2" stroke="#8ab4f8" strokeWidth="3" strokeLinecap="round" />
          </g>
        </svg>
      </div>

      {/* Rounded 7-day bar chart with Goal line */}
      <div className="relative mt-auto pt-4">
        <div
          className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed"
          style={{
            top: `${16 + (1 - Math.min(1, goal / maxStep)) * 120}px`,
            borderColor: "#16d690",
            opacity: 0.65,
          }}
        >
          <span className="absolute -top-4 right-0 text-[10px] font-semibold text-[#16d690] tabular-nums">
            Goal {goal >= 1000 ? `${(goal / 1000).toFixed(0)}k` : goal}
          </span>
        </div>
        <div className="flex h-[120px] items-end gap-2">
          {h.steps.week.map((v, i) => {
            const isToday = i === dow;
            const hit = v >= goal;
            return (
              <div key={DAYS[i]} className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                <div className="relative flex h-[120px] w-full items-end">
                  <motion.div
                    initial={{ height: 0 }}
                    animate={{ height: v > 0 ? `${Math.max(6, Math.min(100, (v / maxStep) * 100))}%` : "2px" }}
                    transition={{ duration: 0.6 }}
                    className="w-full rounded-t-[10px] rounded-b-[4px] transition-transform duration-150 group-hover:scale-x-[1.06] group-hover:brightness-110"
                    style={{
                      background: isToday
                        ? "linear-gradient(180deg, #3cf2ae 0%, #0e9f6e 100%)"
                        : hit
                          ? "linear-gradient(180deg, #a7f3d0 0%, #34d399 100%)"
                          : "linear-gradient(180deg, #38b88a 0%, #1d5d4e 100%)",
                    }}
                    title={`${DAYS[i]}: ${v.toLocaleString()} steps`}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-1.5 flex gap-2">
          {DAYS.map((d, i) => (
            <span key={d} className={`flex-1 text-center text-[10.5px] font-semibold ${i === dow ? "text-[#16d690]" : "text-[var(--dl-ink-3)]"}`}>
              {d}
            </span>
          ))}
        </div>
      </div>
    </Panel>
  );
}

/* ── 4. Sleep Arc (Draggable Moon & Sun + Starry Constellation) ──── */
export function SleepWidget({ h }: { h: HealthState }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragging, setDragging] = useState<"bed" | "wake" | null>(null);
  const [hoverNight, setHoverNight] = useState<number | null>(null);

  const slept = sleepHours(h.sleep.bed, h.sleep.wake);
  const hrsInt = Math.floor(slept);
  const minsRem = Math.round((slept - hrsInt) * 60);
  const onTarget = slept >= 7 && slept <= 9;
  const sleepAvg = h.sleep.nights.length ? h.sleep.nights.reduce((a, b) => a + b, 0) / h.sleep.nights.length : 0;
  const goodCount = h.sleep.nights.filter((n) => n >= 7).length;

  // Map clock minutes to arc parameter t in [0..1]: 20:00 (1200) -> 10:00 next day (2040), 14 hours span
  const ARC_START = 20 * 60;
  const ARC_SPAN = 14 * 60;
  const toLinearMin = (m: number) => (m < 14 * 60 ? m + 24 * 60 : m);
  const toArcT = (m: number) => Math.max(0, Math.min(1, (toLinearMin(m) - ARC_START) / ARC_SPAN));
  const ptOnArc = (t: number, r = 92) => {
    const ang = Math.PI - t * Math.PI;
    return { x: 140 + Math.cos(ang) * r, y: 122 - Math.sin(ang) * r };
  };

  const bedT = toArcT(h.sleep.bed);
  const wakeT = toArcT(h.sleep.wake);
  const bedPt = ptOnArc(bedT);
  const wakePt = ptOnArc(wakeT);

  const arcSegmentPath = (t0: number, t1: number, r = 92) => {
    const steps = 28;
    const pts = Array.from({ length: steps + 1 }, (_, i) => ptOnArc(t0 + ((t1 - t0) * i) / steps, r));
    return pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  };

  const handlePointer = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragging || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 280 - 140;
    const y = 122 - ((e.clientY - rect.top) / rect.height) * 150;
    let ang = Math.atan2(y, x);
    if (ang < 0) ang = x < 0 ? Math.PI : 0;
    const t = Math.max(0, Math.min(1, 1 - ang / Math.PI));
    const linMin = Math.round((ARC_START + t * ARC_SPAN) / 15) * 15;
    const modMin = ((linMin % 1440) + 1440) % 1440;
    patchHealth((s) => {
      const bed = dragging === "bed" ? modMin : s.sleep.bed;
      const wake = dragging === "wake" ? modMin : s.sleep.wake;
      const hrs = sleepHours(bed, wake);
      const nights = [...s.sleep.nights];
      nights[nights.length - 1] = hrs;
      return { ...s, sleep: { ...s.sleep, bed, wake, nights } };
    });
  };

  return (
    <Panel>
      <PanelHead icon={Moon} tone="violet" title="Sleep" sub="Drag the moon and the sun to set tonight's plan" />

      {/* Interactive semicircle clock arc */}
      <div className="flex flex-col items-center">
        <svg
          ref={svgRef}
          viewBox="0 0 280 150"
          className="h-[154px] w-full max-w-[300px] touch-none select-none"
          onPointerMove={handlePointer}
          onPointerUp={() => setDragging(null)}
          onPointerLeave={() => setDragging(null)}
        >
          <defs>
            <linearGradient id="dl-sleep-grad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#7c5cff" />
              <stop offset="50%" stopColor="#b084f5" />
              <stop offset="100%" stopColor="#ffc53d" />
            </linearGradient>
          </defs>

          {/* Base track */}
          <path d={arcSegmentPath(0, 1)} fill="none" stroke="var(--dl-track)" strokeWidth="14" strokeLinecap="round" />
          {/* Active sleep arc */}
          {wakeT > bedT && (
            <path d={arcSegmentPath(bedT, wakeT)} fill="none" stroke="url(#dl-sleep-grad)" strokeWidth="14" strokeLinecap="round" />
          )}

          {/* Hour labels inside arc */}
          {["20", "22", "00", "02", "04", "06", "08", "10"].map((lbl, i) => {
            const p = ptOnArc(i / 7, 70);
            return (
              <text key={lbl} x={p.x} y={p.y + 4} textAnchor="middle" fontSize="9.5" fill="var(--dl-ink-3)" className="tabular-nums">
                {lbl}
              </text>
            );
          })}

          {/* Center duration */}
          <text x="140" y="96" textAnchor="middle" fontSize="29" className="dl-display tabular-nums" fill="var(--dl-ink)">
            {hrsInt}h {String(minsRem).padStart(2, "0")}m
          </text>
          <text x="140" y="114" textAnchor="middle" fontSize="10.5" fill="var(--dl-ink-3)" className="tabular-nums">
            {fmt(h.sleep.bed)} → {fmt(h.sleep.wake)}
          </text>

          {/* Moon handle (bedtime) */}
          <g
            transform={`translate(${bedPt.x}, ${bedPt.y})`}
            className="cursor-grab active:cursor-grabbing"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging("bed");
            }}
          >
            <circle r="13" fill="#7c5cff" stroke="var(--dl-surface)" strokeWidth="3" />
            <circle cx="-1" cy="0" r="5" fill="#fff" />
            <circle cx="2" cy="-1.5" r="4.5" fill="#7c5cff" />
          </g>

          {/* Sun handle (wake) */}
          <g
            transform={`translate(${wakePt.x}, ${wakePt.y})`}
            className="cursor-grab active:cursor-grabbing"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragging("wake");
            }}
          >
            <circle r="13" fill="#ffc53d" stroke="var(--dl-surface)" strokeWidth="3" />
            <circle r="4.5" fill="#0b0f1e" />
          </g>
        </svg>

        <div className="mb-4 flex flex-wrap justify-center gap-2 text-[11px] font-semibold">
          <span className="rounded-full px-2.5 py-1 tabular-nums" style={{ background: "var(--dl-soft-violet)", color: "var(--dl-tone-violet)" }}>
            Bed {fmt(h.sleep.bed)}
          </span>
          <span className="rounded-full px-2.5 py-1 tabular-nums" style={{ background: "var(--dl-soft-sun)", color: "var(--dl-tone-sun)" }}>
            Wake {fmt(h.sleep.wake)}
          </span>
          <span
            className="rounded-full px-2.5 py-1"
            style={{
              background: onTarget ? "var(--dl-soft-green)" : "var(--dl-soft-coral)",
              color: onTarget ? "var(--dl-tone-green)" : "var(--dl-tone-coral)",
            }}
          >
            {onTarget ? "On target" : slept < 7 ? "Short sleep" : "Long sleep"}
          </span>
        </div>
      </div>

      {/* Starry constellation chart for last 7 nights */}
      <div
        className="mt-auto overflow-hidden rounded-[18px] border p-3.5"
        style={{ background: "linear-gradient(180deg, #1b2149 0%, #161d40 100%)", borderColor: "rgba(255,255,255,0.06)" }}
      >
        <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-white/80">
          <span>Last 7 nights</span>
          <span className="tabular-nums">
            avg {sleepAvg.toFixed(1)}h · {goodCount} good
          </span>
        </div>
        <svg viewBox="0 0 320 76" className="h-[74px] w-full overflow-visible">
          {/* Constellation connecting lines */}
          <polyline
            fill="none"
            stroke="#9a8cff"
            strokeWidth="1.5"
            opacity="0.7"
            points={h.sleep.nights
              .map((v, i) => {
                const x = 22 + (i * 276) / Math.max(1, h.sleep.nights.length - 1);
                const y = 60 - (Math.max(0, Math.min(9.5, v)) / 9.5) * 44;
                return `${x.toFixed(1)},${y.toFixed(1)}`;
              })
              .join(" ")}
          />
          {h.sleep.nights.map((v, i) => {
            const x = 22 + (i * 276) / Math.max(1, h.sleep.nights.length - 1);
            const y = 60 - (Math.max(0, Math.min(9.5, v)) / 9.5) * 44;
            const good = v >= 7;
            const on = hoverNight === i;
            return (
              <g
                key={i}
                transform={`translate(${x}, ${y})`}
                className="cursor-pointer"
                onMouseEnter={() => setHoverNight(i)}
                onMouseLeave={() => setHoverNight(null)}
              >
                <circle r={on ? 12 : 8} fill={good ? "#ffd966" : "#a48dff"} opacity={on ? 0.32 : 0.16} />
                <path
                  d="M0,-7 L1.8,-1.8 L7,0 L1.8,1.8 L0,7 L-1.8,1.8 L-7,0 L-1.8,-1.8 Z"
                  fill={good ? "#ffe07a" : "#c5b6ff"}
                  transform={`scale(${on ? 1.3 : 1})`}
                  className="transition-transform duration-150"
                />
                {on && (
                  <text y="-12" textAnchor="middle" fontSize="10" fontWeight="700" fill="#fff" className="tabular-nums">
                    {v > 0 ? `${v}h` : "—"}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </Panel>
  );
}

/* ── 5. Today's Plate (Interactive 4-quadrant SVG) ───────────────── */
export function PlateWidget({ h }: { h: HealthState }) {
  const [hoverKey, setHoverKey] = useState<keyof typeof PLATE_GOAL | null>(null);
  const totalPortions = PLATE_META.reduce((n, p) => n + h.plate[p.key], 0);
  const totalGoal = PLATE_META.reduce((n, p) => n + PLATE_GOAL[p.key], 0);
  const pct = totalGoal > 0 ? Math.round((totalPortions / totalGoal) * 100) : 0;

  const bump = (k: keyof typeof PLATE_GOAL, delta: number, e?: React.MouseEvent) => {
    const next = Math.max(0, Math.min(PLATE_GOAL[k] + 2, h.plate[k] + delta));
    if (delta > 0 && e && next === PLATE_GOAL[k]) burst(e.clientX, e.clientY, { count: 10, word: cheer() });
    patchHealth((s) => ({ ...s, plate: { ...s.plate, [k]: next } }));
  };

  // Quadrants: TR=veg, BR=protein, BL=grains, TL=fruit
  const quads: { key: keyof typeof PLATE_GOAL; path: string; cx: number; cy: number }[] = [
    { key: "veg", path: "M90,90 L90,22 A68,68 0 0,1 158,90 Z", cx: 118, cy: 62 },
    { key: "protein", path: "M90,90 L158,90 A68,68 0 0,1 90,158 Z", cx: 118, cy: 118 },
    { key: "grains", path: "M90,90 L90,158 A68,68 0 0,1 22,90 Z", cx: 62, cy: 118 },
    { key: "fruit", path: "M90,90 L22,90 A68,68 0 0,1 90,22 Z", cx: 62, cy: 62 },
  ];

  return (
    <Panel>
      <PanelHead icon={Utensils} tone="sun" title="Today's plate" sub={`${totalPortions} of ${totalGoal} portions · tap the plate to add one`} />
      <div className="flex flex-1 flex-col items-center gap-6 sm:flex-row">
        <svg viewBox="0 0 180 180" className="h-[188px] w-[188px] shrink-0">
          {/* Outer rim */}
          <circle cx="90" cy="90" r="80" fill="var(--dl-surface-2)" stroke="var(--dl-line-2)" strokeWidth="2.5" />
          <circle cx="90" cy="90" r="70" fill="var(--dl-plate)" stroke="var(--dl-line)" strokeWidth="1.5" />

          {quads.map((q) => {
            const meta = PLATE_META.find((m) => m.key === q.key)!;
            const val = h.plate[q.key];
            const goal = PLATE_GOAL[q.key];
            const fillRatio = Math.min(1, val / goal);
            const on = hoverKey === q.key;
            return (
              <g
                key={q.key}
                className="cursor-pointer transition-transform duration-200"
                style={{ transformOrigin: "90px 90px", transform: on ? "scale(1.04)" : "scale(1)" }}
                onMouseEnter={() => setHoverKey(q.key)}
                onMouseLeave={() => setHoverKey(null)}
                onClick={(e) => bump(q.key, 1, e)}
              >
                <path d={q.path} fill={meta.bg} stroke="var(--dl-plate)" strokeWidth="3" />
                {fillRatio > 0 && (
                  <path
                    d={q.path}
                    fill={meta.color}
                    opacity={0.85}
                    style={{
                      transformOrigin: "90px 90px",
                      transform: `scale(${0.42 + fillRatio * 0.58})`,
                      transition: "transform 0.35s cubic-bezier(0.22,1,0.36,1)",
                    }}
                  />
                )}
                {fillRatio > 0 && <circle cx={q.cx} cy={q.cy} r="3.5" fill="#fff" opacity="0.85" />}
              </g>
            );
          })}

          {/* Center percentage */}
          <circle cx="90" cy="90" r="24" fill="var(--dl-surface)" stroke="var(--dl-line-2)" strokeWidth="2" />
          <text x="90" y="95" textAnchor="middle" fontSize="13.5" fontWeight="700" fill="var(--dl-ink)" className="tabular-nums">
            {pct}%
          </text>
        </svg>

        <div className="w-full flex-1 space-y-3.5">
          {PLATE_META.map((p) => {
            const val = h.plate[p.key];
            const goal = PLATE_GOAL[p.key];
            const on = hoverKey === p.key;
            return (
              <div
                key={p.key}
                onMouseEnter={() => setHoverKey(p.key)}
                onMouseLeave={() => setHoverKey(null)}
                className="cursor-pointer rounded-xl px-2 py-1 transition-colors"
                style={{ background: on ? "var(--dl-surface-2)" : "transparent" }}
                onClick={(e) => bump(p.key, 1, e)}
              >
                <div className="mb-1 flex items-center justify-between text-[12.5px]">
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
                    {p.label}
                  </span>
                  <span className="font-semibold text-[var(--dl-ink-2)] tabular-nums">
                    {val}/{goal}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[var(--dl-track)]">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.min(100, (val / goal) * 100)}%` }}
                    className="h-full rounded-full"
                    style={{ background: p.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Panel>
  );
}

/* ── 6. This Week's Meals & Auto Grocery List ────────────────────── */
export function MealsWidget({ h }: { h: HealthState }) {
  const [newMeal, setNewMeal] = useState("");
  const [newItems, setNewItems] = useState("");
  const groceries = Array.from(new Set(h.meals.filter((m) => m.on).flatMap((m) => m.items))).sort();
  const boughtSet = new Set(h.bought);
  const boughtCount = groceries.filter((g) => boughtSet.has(g)).length;

  const toggleItem = (item: string) => {
    patchHealth((s) => ({
      ...s,
      bought: s.bought.includes(item) ? s.bought.filter((x) => x !== item) : [...s.bought, item],
    }));
  };

  const addMeal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMeal.trim()) return;
    const items = newItems
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    patchHealth((s) => ({
      ...s,
      meals: [...s.meals, { id: uid(), day: s.meals.length % 7, name: newMeal.trim(), items: items.length ? items : [newMeal.trim()], on: true }],
    }));
    setNewMeal("");
    setNewItems("");
  };

  return (
    <Panel>
      <PanelHead
        icon={ShoppingBasket}
        tone="green"
        title="This week's meals"
        sub="Tap a meal to add it to the list"
        right={
          <span className="rounded-full px-3 py-1 text-[11.5px] font-semibold tabular-nums" style={{ background: "var(--dl-surface-2)", color: "var(--dl-ink-2)" }}>
            {boughtCount}/{groceries.length} in basket
          </span>
        }
      />

      {/* Horizontal day meal cards */}
      <div className="dl-hscroll mb-4 flex gap-2 overflow-x-auto pb-1">
        {h.meals.length === 0 && (
          <p className="py-3 text-[13px] text-[var(--dl-ink-3)]">No meals planned yet. Add one below.</p>
        )}
        {h.meals.map((m) => (
          <button
            key={m.id}
            onClick={() => patchHealth((s) => ({ ...s, meals: s.meals.map((x) => (x.id === m.id ? { ...x, on: !x.on } : x)) }))}
            className="flex min-w-[106px] shrink-0 flex-col rounded-[14px] border px-3 py-2.5 text-left transition-all duration-150 hover:-translate-y-0.5"
            style={{
              borderColor: m.on ? "color-mix(in srgb, var(--dl-mint) 40%, transparent)" : "var(--dl-line)",
              background: m.on ? "var(--dl-soft-green)" : "var(--dl-surface-2)",
            }}
          >
            <span className="text-[10px] font-bold tracking-[0.12em] uppercase" style={{ color: m.on ? "var(--dl-tone-green)" : "var(--dl-ink-3)" }}>
              {DAYS[m.day % 7]}
            </span>
            <span className="mt-1 line-clamp-2 text-[12.5px] leading-tight font-semibold">{m.name}</span>
          </button>
        ))}
      </div>

      {/* Auto-generated 2-column grocery list */}
      <Eyebrow className="mb-2">Grocery list · made from the plan</Eyebrow>
      {groceries.length === 0 ? (
        <p className="py-4 text-[13px] text-[var(--dl-ink-3)]">Tap a meal above to populate your shopping list.</p>
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-2">
          {groceries.map((item) => {
            const on = boughtSet.has(item);
            return (
              <button
                key={item}
                onClick={() => toggleItem(item)}
                className="flex items-center gap-2.5 py-0.5 text-left text-[13px] transition-opacity hover:opacity-85"
              >
                <span className="dl-check !h-[18px] !w-[18px] shrink-0" data-on={on}>
                  {on && <Check className="h-3 w-3" strokeWidth={3} />}
                </span>
                <span className={`truncate ${on ? "text-[var(--dl-ink-3)] line-through" : "text-[var(--dl-ink)]"}`}>{item}</span>
              </button>
            );
          })}
        </div>
      )}

      <form onSubmit={addMeal} className="mt-auto grid gap-2 pt-4 sm:grid-cols-[1fr_1.3fr_auto]">
        <input className="dl-input h-9" placeholder="Add a meal…" value={newMeal} onChange={(e) => setNewMeal(e.target.value)} />
        <input className="dl-input h-9" placeholder="Ingredients (comma separated)" value={newItems} onChange={(e) => setNewItems(e.target.value)} />
        <button className="dl-btn dl-btn-sm dl-btn-primary h-9 px-3.5" disabled={!newMeal.trim()}>
          Add
        </button>
      </form>
    </Panel>
  );
}

/* ── Samsung Health Extra Widgets (synced to the same healthStore) ─ */
export function EnergyScoreWidget({ h }: { h: HealthState }) {
  const es = computeEnergyScore(h);
  const r = 64;
  const semi = Math.PI * r;
  const offset = semi * (1 - Math.max(0, Math.min(1, es.score / 100)));

  return (
    <Panel>
      <PanelHead icon={Zap} tone="blue" title="Energy score" sub="Readiness calculated from sleep, activity, hydration, and stress" />
      <div className="flex flex-col items-center gap-5 sm:flex-row">
        <div className="relative flex h-[116px] w-[170px] shrink-0 items-end justify-center">
          <svg viewBox="0 0 160 98" className="h-full w-full overflow-visible">
            <defs>
              <linearGradient id="dl-energy-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#00c896" />
                <stop offset="100%" stopColor="#3451e8" />
              </linearGradient>
            </defs>
            <path d="M16 84 A64 64 0 0 1 144 84" fill="none" stroke="var(--dl-track)" strokeWidth="14" strokeLinecap="round" />
            <motion.path
              d="M16 84 A64 64 0 0 1 144 84"
              fill="none"
              stroke="url(#dl-energy-grad)"
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={semi}
              initial={{ strokeDashoffset: semi }}
              animate={{ strokeDashoffset: offset }}
              transition={{ duration: 0.7 }}
            />
          </svg>
          <div className="absolute inset-x-0 bottom-1 text-center">
            <p className="dl-display text-[38px] leading-none tabular-nums">{es.score > 0 ? es.score : "—"}</p>
            <p className="mt-1 text-[12px] font-semibold text-[var(--dl-ink-2)]">{es.label}</p>
          </div>
        </div>
        <div className="grid w-full flex-1 grid-cols-2 gap-x-5 gap-y-3">
          {[
            { label: "Sleep", val: es.sleepPart, color: "#7c5cff" },
            { label: "Activity", val: es.activityPart, color: "#00c896" },
            { label: "Hydration", val: es.hydrationPart, color: "#1d8fe1" },
            { label: "Calm", val: es.stressPart, color: "#e5486a" },
          ].map((f) => (
            <div key={f.label}>
              <div className="mb-1 flex items-center justify-between text-[12px]">
                <span className="font-medium text-[var(--dl-ink-2)]">{f.label}</span>
                <span className="font-semibold tabular-nums">{f.val}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[var(--dl-track)]">
                <motion.div initial={{ width: 0 }} animate={{ width: `${Math.min(100, f.val)}%` }} className="h-full rounded-full" style={{ background: f.color }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}

export function DailyActivityWidget({ h, now }: { h: HealthState; now: Date }) {
  const dow = (now.getDay() + 6) % 7;
  const stepPct = Math.min(1, h.steps.today / Math.max(1, h.steps.goal));
  const minPct = Math.min(1, h.activity.activeMin / Math.max(1, h.activity.activeMinGoal));
  const calPct = Math.min(1, h.activity.calories / Math.max(1, h.activity.caloriesGoal));

  const rings = [
    { r: 58, pct: stepPct, color: "#00c896" },
    { r: 44, pct: minPct, color: "#2f80ed" },
    { r: 30, pct: calPct, color: "#ff5a5f" },
  ];

  const bumpSteps = (delta: number, e: React.MouseEvent) => {
    if (h.steps.today + delta >= h.steps.goal && h.steps.today < h.steps.goal) {
      burst(e.clientX, e.clientY, { count: 18, word: "Step goal!" });
    }
    patchHealth((s) => {
      const today = Math.max(0, s.steps.today + delta);
      const week = [...s.steps.week];
      week[dow] = today;
      return { ...s, steps: { ...s.steps, today, week } };
    });
  };

  return (
    <Panel>
      <PanelHead icon={Flame} tone="green" title="Daily activity" sub="Steps, active time, and active calories burned" />
      <div className="flex flex-col items-center gap-5 sm:flex-row">
        <div className="relative h-[140px] w-[140px] shrink-0">
          <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
            {rings.map((ring) => {
              const c = 2 * Math.PI * ring.r;
              return (
                <g key={ring.r}>
                  <circle cx="70" cy="70" r={ring.r} fill="none" stroke="var(--dl-track)" strokeWidth="10" />
                  <motion.circle
                    cx="70"
                    cy="70"
                    r={ring.r}
                    fill="none"
                    stroke={ring.color}
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={c}
                    initial={{ strokeDashoffset: c }}
                    animate={{ strokeDashoffset: c * (1 - ring.pct) }}
                    transition={{ duration: 0.7 }}
                  />
                </g>
              );
            })}
          </svg>
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Heart className="h-5 w-5" style={{ color: "#ff5a5f" }} fill={stepPct >= 1 && minPct >= 1 && calPct >= 1 ? "#ff5a5f" : "none"} />
          </span>
        </div>

        <div className="w-full flex-1 space-y-3">
          {[
            { label: "Steps", value: h.steps.today.toLocaleString(), goal: `/ ${h.steps.goal.toLocaleString()}`, color: "#00c896", actionLabel: "+1k", onClick: (e: React.MouseEvent) => bumpSteps(1000, e) },
            { label: "Active time", value: `${h.activity.activeMin}`, goal: `/ ${h.activity.activeMinGoal} min`, color: "#2f80ed", actionLabel: "+15m", onClick: () => patchHealth((s) => ({ ...s, activity: { ...s.activity, activeMin: s.activity.activeMin + 15 } })) },
            { label: "Activity calories", value: `${h.activity.calories}`, goal: `/ ${h.activity.caloriesGoal} kcal`, color: "#ff5a5f", actionLabel: "+50", onClick: () => patchHealth((s) => ({ ...s, activity: { ...s.activity, calories: s.activity.calories + 50 } })) },
          ].map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[12px] font-medium" style={{ color: row.color }}>{row.label}</p>
                <p className="flex items-baseline gap-1 text-[17px] font-bold tabular-nums">
                  <span>{row.value}</span>
                  <span className="text-[12px] font-normal text-[var(--dl-ink-3)]">{row.goal}</span>
                </p>
              </div>
              <button onClick={row.onClick} className="dl-btn dl-btn-sm dl-btn-ghost shrink-0 whitespace-nowrap">{row.actionLabel}</button>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}

export function HeartRateWidget({ h }: { h: HealthState }) {
  const [bpmInput, setBpmInput] = useState("");
  const hr = h.heartRate;
  const pts = hr.history;
  const lo = pts.length ? Math.min(...pts) - 6 : 45;
  const hi = pts.length ? Math.max(...pts) + 6 : 130;
  const span = Math.max(10, hi - lo);
  const path = pts
    .map((v, i) => `${i === 0 ? "M" : "L"}${(pts.length > 1 ? (i / (pts.length - 1)) * 280 : 140).toFixed(1)},${(78 - ((v - lo) / span) * 66).toFixed(1)}`)
    .join(" ");

  const logBpm = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Math.round(Number(bpmInput));
    if (!val || val < 30 || val > 220) return;
    patchHealth((s) => {
      const history = [...s.heartRate.history.slice(-11), val];
      return { ...s, heartRate: { current: val, resting: s.heartRate.resting > 0 ? Math.min(s.heartRate.resting, val) : val, min: Math.min(...history), max: Math.max(...history), history } };
    });
    setBpmInput("");
  };

  return (
    <Panel>
      <PanelHead icon={HeartPulse} tone="coral" title="Heart rate" sub={hr.current > 0 ? `Resting ${hr.resting} bpm · Range ${hr.min}–${hr.max} bpm` : "No readings logged yet"} />
      <div className="mb-3 flex items-baseline justify-between">
        <p className="flex items-baseline gap-1.5">
          <span className="dl-display text-[42px] leading-none tabular-nums">{hr.current > 0 ? hr.current : "—"}</span>
          <span className="text-[13px] font-semibold text-[var(--dl-ink-3)]">bpm</span>
        </p>
        {hr.current > 0 && (
          <span className="text-[12px] font-medium text-[var(--dl-ink-2)] tabular-nums">
            Min {hr.min} · Avg {Math.round(pts.reduce((a, b) => a + b, 0) / Math.max(1, pts.length))} · Max {hr.max}
          </span>
        )}
      </div>
      <div className="mb-4 flex h-[92px] items-center justify-center rounded-2xl bg-[var(--dl-surface-2)] px-3 py-2">
        {pts.length >= 2 ? (
          <svg viewBox="0 0 280 86" className="h-full w-full overflow-visible" preserveAspectRatio="none">
            <path d={path} fill="none" stroke="#e5486a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            {pts.map((v, i) => (
              <circle key={i} cx={(i / (pts.length - 1)) * 280} cy={78 - ((v - lo) / span) * 66} r={i === pts.length - 1 ? 4 : 2.5} fill="#e5486a" />
            ))}
          </svg>
        ) : (
          <p className="text-[12.5px] text-[var(--dl-ink-3)]">Log at least two readings to see today&apos;s curve.</p>
        )}
      </div>
      <form onSubmit={logBpm} className="mt-auto flex gap-2">
        <input type="number" min={30} max={220} className="dl-input h-9 flex-1" placeholder="Enter BPM (e.g. 72)" value={bpmInput} onChange={(e) => setBpmInput(e.target.value)} />
        <button className="dl-btn dl-btn-sm dl-btn-primary h-9 px-4" style={{ background: "#e5486a" }} disabled={!Number(bpmInput)}>Log</button>
      </form>
    </Panel>
  );
}

export function StressWidget({ h }: { h: HealthState }) {
  const [breathing, setBreathing] = useState(false);
  const [phase, setPhase] = useState<"Inhale" | "Hold" | "Exhale">("Inhale");

  useEffect(() => {
    if (!breathing) return;
    const seq: ("Inhale" | "Hold" | "Exhale")[] = ["Inhale", "Hold", "Exhale"];
    let idx = 0;
    setPhase(seq[0]);
    const id = setInterval(() => {
      idx = (idx + 1) % seq.length;
      setPhase(seq[idx]);
    }, 4000);
    return () => clearInterval(id);
  }, [breathing]);

  const setStress = (level: number) => patchHealth((s) => ({ ...s, stress: { level, history: [...s.stress.history.slice(-6), level] } }));
  const addMindful = (mins: number, e?: React.MouseEvent) => {
    if (e) burst(e.clientX, e.clientY, { count: 10, word: `+${mins} min` });
    patchHealth((s) => ({ ...s, mindfulness: { ...s.mindfulness, minutes: s.mindfulness.minutes + mins } }));
  };

  return (
    <Panel>
      <PanelHead icon={Wind} tone="violet" title="Stress & breathing" sub={`${stressLabel(h.stress.level)}${h.stress.level > 0 ? ` (${h.stress.level}/100)` : ""} · ${h.mindfulness.minutes}/${h.mindfulness.goal} calm min`} />
      <div className="mb-3">
        <div className="relative h-3 w-full rounded-full" style={{ background: "linear-gradient(90deg, #00c896 0%, #f5a700 50%, #e5486a 100%)" }}>
          {h.stress.level > 0 && (
            <span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow" style={{ left: `${Math.max(4, Math.min(96, h.stress.level))}%`, background: "var(--dl-ink)" }} />
          )}
        </div>
        <div className="mt-1.5 flex justify-between text-[11px] font-medium text-[var(--dl-ink-3)]">
          <span>Low</span><span>Moderate</span><span>High</span>
        </div>
      </div>
      <div className="mb-4 flex gap-1.5">
        {[{ label: "Calm", v: 22 }, { label: "Balanced", v: 48 }, { label: "Tense", v: 78 }].map((b) => (
          <button key={b.label} onClick={() => setStress(b.v)} className="dl-btn dl-btn-sm flex-1" style={{ background: Math.abs(h.stress.level - b.v) < 12 && h.stress.level > 0 ? "var(--dl-primary-soft)" : "var(--dl-surface-2)", color: Math.abs(h.stress.level - b.v) < 12 && h.stress.level > 0 ? "var(--dl-primary)" : "var(--dl-ink)" }}>{b.label}</button>
        ))}
      </div>
      <div className="mt-auto flex items-center justify-between gap-4 rounded-2xl bg-[var(--dl-surface-2)] p-3.5">
        <div className="flex items-center gap-3">
          <motion.div animate={breathing ? { scale: phase === "Exhale" ? 0.85 : 1.22 } : { scale: 1 }} transition={{ duration: 3.6, ease: "easeInOut" }} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full" style={{ background: "rgba(124,92,255,0.18)", color: "#7c5cff" }}>
            <Wind className="h-5 w-5" />
          </motion.div>
          <div>
            <p className="text-[13.5px] font-semibold">{breathing ? phase : "Guided breathing"}</p>
            <p className="text-[12px] text-[var(--dl-ink-3)]">{breathing ? "Follow the 4-second rhythm" : "Lower stress in one minute"}</p>
          </div>
        </div>
        <div className="flex gap-1.5">
          <button onClick={() => { if (breathing) addMindful(2); setBreathing((v) => !v); }} className="dl-btn dl-btn-sm dl-btn-primary" style={{ background: breathing ? "#e5486a" : "#7c5cff" }}>{breathing ? "Done" : "Start"}</button>
          <button onClick={(e) => addMindful(5, e)} className="dl-btn dl-btn-sm dl-btn-ghost">+5m</button>
        </div>
      </div>
    </Panel>
  );
}

export function VitalsWidget({ h, now }: { h: HealthState; now: Date }) {
  const [spo2In, setSpo2In] = useState("");
  const [sysIn, setSysIn] = useState("");
  const [diaIn, setDiaIn] = useState("");

  const saveSpo2 = (e: React.FormEvent) => {
    e.preventDefault();
    const v = Math.min(100, Math.max(70, Math.round(Number(spo2In))));
    if (!v) return;
    patchHealth((s) => ({ ...s, spo2: { value: v, updatedAt: hhmm(now) } }));
    setSpo2In("");
  };
  const saveBp = (e: React.FormEvent) => {
    e.preventDefault();
    const sys = Math.round(Number(sysIn));
    const dia = Math.round(Number(diaIn));
    if (sys < 60 || sys > 250 || dia < 40 || dia > 160) return;
    patchHealth((s) => ({ ...s, bp: { systolic: sys, diastolic: dia, updatedAt: hhmm(now) } }));
    setSysIn("");
    setDiaIn("");
  };

  return (
    <Panel>
      <PanelHead icon={Activity} tone="sky" title="Blood oxygen & pressure" sub="SpO₂ saturation and blood pressure log" />
      <div className="space-y-4">
        <div className="rounded-2xl bg-[var(--dl-surface-2)] p-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <p className="text-[12px] font-semibold text-[#1d8fe1]">Blood oxygen (SpO₂)</p>
              <p className="dl-display mt-0.5 text-[32px] leading-none tabular-nums">{h.spo2.value > 0 ? `${h.spo2.value}%` : "—"}</p>
            </div>
            <span className="text-[12px] text-[var(--dl-ink-3)]">{h.spo2.value > 0 ? `${h.spo2.value >= 95 ? "Normal" : "Low"} · ${h.spo2.updatedAt}` : "No reading"}</span>
          </div>
          <form onSubmit={saveSpo2} className="mt-3 flex gap-2">
            <input type="number" min={70} max={100} className="dl-input h-8 flex-1 text-[12.5px]" placeholder="SpO₂ % (e.g. 98)" value={spo2In} onChange={(e) => setSpo2In(e.target.value)} />
            <button className="dl-btn dl-btn-sm dl-btn-ghost h-8" disabled={!Number(spo2In)}>Save</button>
          </form>
        </div>
        <div className="rounded-2xl bg-[var(--dl-surface-2)] p-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <p className="text-[12px] font-semibold text-[#e5486a]">Blood pressure</p>
              <p className="dl-display mt-0.5 text-[32px] leading-none tabular-nums">{h.bp.systolic > 0 ? `${h.bp.systolic}/${h.bp.diastolic}` : "—"}{h.bp.systolic > 0 && <span className="ml-1 text-[13px] font-normal text-[var(--dl-ink-3)]">mmHg</span>}</p>
            </div>
            <span className="text-[12px] text-[var(--dl-ink-3)]">{bpCategory(h.bp.systolic, h.bp.diastolic)}{h.bp.updatedAt ? ` · ${h.bp.updatedAt}` : ""}</span>
          </div>
          <form onSubmit={saveBp} className="mt-3 grid grid-cols-[1fr_1fr_auto] gap-2">
            <input type="number" min={60} max={250} className="dl-input h-8 text-[12.5px]" placeholder="SYS (120)" value={sysIn} onChange={(e) => setSysIn(e.target.value)} />
            <input type="number" min={40} max={160} className="dl-input h-8 text-[12.5px]" placeholder="DIA (80)" value={diaIn} onChange={(e) => setDiaIn(e.target.value)} />
            <button className="dl-btn dl-btn-sm dl-btn-ghost h-8" disabled={!Number(sysIn) || !Number(diaIn)}>Save</button>
          </form>
        </div>
      </div>
    </Panel>
  );
}

export function FoodWidget({ h, now }: { h: HealthState; now: Date }) {
  const [fName, setFName] = useState("");
  const [fKcal, setFKcal] = useState("");
  const [fMeal, setFMeal] = useState<FoodEntry["meal"]>("Lunch");
  const eaten = h.nutrition.foods.reduce((n, f) => n + f.kcal, 0);
  const carbs = h.nutrition.foods.reduce((n, f) => n + f.carbs, 0);
  const protein = h.nutrition.foods.reduce((n, f) => n + f.protein, 0);
  const fat = h.nutrition.foods.reduce((n, f) => n + f.fat, 0);
  const left = h.nutrition.kcalGoal - eaten;

  const addFood = (e: React.FormEvent) => {
    e.preventDefault();
    const kcal = Math.round(Number(fKcal));
    if (!fName.trim() || !kcal) return;
    patchHealth((s) => ({
      ...s,
      nutrition: {
        ...s.nutrition,
        foods: [...s.nutrition.foods, { id: uid(), name: fName.trim(), kcal, carbs: Math.round((kcal * 0.45) / 4), protein: Math.round((kcal * 0.25) / 4), fat: Math.round((kcal * 0.3) / 9), meal: fMeal, at: hhmm(now) }],
      },
    }));
    setFName("");
    setFKcal("");
  };

  return (
    <Panel>
      <PanelHead icon={Utensils} tone="sun" title="Calorie & food log" sub={`${eaten.toLocaleString()} / ${h.nutrition.kcalGoal.toLocaleString()} kcal · ${left >= 0 ? `${left.toLocaleString()} left` : `${Math.abs(left).toLocaleString()} over`}`} />
      <Meter pct={eaten / Math.max(1, h.nutrition.kcalGoal)} tone={left < 0 ? "coral" : "sun"} height={8} className="mb-3" />
      <div className="mb-3 grid grid-cols-3 gap-2 text-center">
        {[{ label: "Carbs", g: carbs, color: "#f5a700" }, { label: "Protein", g: protein, color: "#e5486a" }, { label: "Fat", g: fat, color: "#3451e8" }].map((m) => (
          <div key={m.label} className="rounded-xl bg-[var(--dl-surface-2)] py-2">
            <p className="text-[11px] font-medium" style={{ color: m.color }}>{m.label}</p>
            <p className="dl-display text-[20px] leading-tight tabular-nums">{m.g}g</p>
          </div>
        ))}
      </div>
      <div className="divide-y divide-[var(--dl-line)]">
        {h.nutrition.foods.length === 0 && <p className="py-4 text-center text-[13px] text-[var(--dl-ink-3)]">No food logged today.</p>}
        {h.nutrition.foods.map((f) => (
          <div key={f.id} className="group flex items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] font-semibold">{f.name}</p>
              <p className="text-[11.5px] text-[var(--dl-ink-3)] tabular-nums">{f.meal} · {f.at}</p>
            </div>
            <span className="text-[13px] font-semibold tabular-nums">{f.kcal} kcal</span>
            <button aria-label="Delete food entry" onClick={() => patchHealth((s) => ({ ...s, nutrition: { ...s.nutrition, foods: s.nutrition.foods.filter((x) => x.id !== f.id) } }))} className="opacity-0 transition-opacity group-hover:opacity-100">
              <Trash2 className="h-3.5 w-3.5 text-[var(--dl-ink-3)] hover:text-[var(--dl-coral)]" />
            </button>
          </div>
        ))}
      </div>
      <form onSubmit={addFood} className="mt-auto grid gap-2 pt-3 sm:grid-cols-[1.3fr_78px_108px_auto]">
        <input className="dl-input h-9" placeholder="Food item…" value={fName} onChange={(e) => setFName(e.target.value)} />
        <input type="number" min={1} className="dl-input h-9" placeholder="kcal" value={fKcal} onChange={(e) => setFKcal(e.target.value)} />
        <Select value={fMeal} onChange={(e) => setFMeal(e.target.value as FoodEntry["meal"])}>
          <option value="Breakfast">Breakfast</option><option value="Lunch">Lunch</option><option value="Dinner">Dinner</option><option value="Snack">Snack</option>
        </Select>
        <button className="dl-btn dl-btn-sm dl-btn-primary h-9 px-3" disabled={!fName.trim() || !Number(fKcal)}>Add</button>
      </form>
    </Panel>
  );
}

export function BodyCompositionWidget({ h }: { h: HealthState }) {
  const bmi = computeBmi(h.body.weightKg, h.body.heightCm);
  const bmiPct = bmi > 0 ? Math.max(0, Math.min(100, ((bmi - 15) / 20) * 100)) : 0;
  const updateField = (key: keyof HealthState["body"], raw: string) => {
    patchHealth((s) => ({ ...s, body: { ...s.body, [key]: Math.max(0, Number(raw) || 0) } }));
  };

  return (
    <Panel>
      <PanelHead icon={Scale} tone="green" title="Body composition" sub={bmi > 0 ? `BMI ${bmi} · ${bmiLabel(bmi)}` : "Enter weight and height to calculate BMI"} />
      <div className="mb-4 grid grid-cols-2 gap-3">
        {[{ key: "weightKg" as const, label: "Weight (kg)", val: h.body.weightKg }, { key: "heightCm" as const, label: "Height (cm)", val: h.body.heightCm }, { key: "bodyFatPct" as const, label: "Body fat (%)", val: h.body.bodyFatPct }, { key: "muscleKg" as const, label: "Muscle (kg)", val: h.body.muscleKg }].map((f) => (
          <label key={f.key} className="rounded-2xl bg-[var(--dl-surface-2)] p-3">
            <span className="block text-[11.5px] font-medium text-[var(--dl-ink-3)]">{f.label}</span>
            <input type="number" step="0.1" min="0" className="dl-display mt-0.5 w-full bg-transparent text-[26px] leading-none tabular-nums outline-none" value={f.val || ""} placeholder="0" onChange={(e) => updateField(f.key, e.target.value)} />
          </label>
        ))}
      </div>
      <div className="mt-auto">
        <div className="mb-1.5 flex items-center justify-between text-[12px]">
          <span className="font-semibold">BMI {bmi > 0 ? bmi : "—"}</span>
          <span className="text-[var(--dl-ink-2)]">{bmiLabel(bmi)}</span>
        </div>
        <div className="relative h-2.5 w-full rounded-full" style={{ background: "linear-gradient(90deg, #1d8fe1 0%, #00c896 35%, #f5a700 70%, #e5486a 100%)" }}>
          {bmi > 0 && <span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow" style={{ left: `${bmiPct}%`, background: "var(--dl-ink)" }} />}
        </div>
        <div className="mt-1 flex justify-between text-[10.5px] text-[var(--dl-ink-3)] tabular-nums"><span>15</span><span>18.5</span><span>25</span><span>30</span><span>35</span></div>
      </div>
    </Panel>
  );
}

export function MedsWidget({ h }: { h: HealthState }) {
  const [name, setName] = useState("");
  const [dose, setDose] = useState("");
  const [time, setTime] = useState("09:00");
  const done = h.meds.filter((m) => m.done).length;

  const addMed = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    patchHealth((s) => ({ ...s, meds: [...s.meds, { id: uid(), name: name.trim(), dose: dose.trim() || "1 dose", time: time || "09:00", done: false }] }));
    setName("");
    setDose("");
  };

  return (
    <Panel>
      <PanelHead icon={Pill} tone="blue" title="Medications" sub={h.meds.length > 0 ? `${done} of ${h.meds.length} taken today` : "Track daily vitamins, supplements, or prescriptions"} />
      <div className="divide-y divide-[var(--dl-line)]">
        {h.meds.length === 0 && <p className="py-6 text-center text-[13px] text-[var(--dl-ink-3)]">No medications or supplements added yet.</p>}
        {h.meds.map((m) => (
          <div key={m.id} className="group flex items-center gap-3 py-2.5">
            <button className="dl-check" data-on={m.done} onClick={(e) => { if (!m.done) burst(e.clientX, e.clientY, { count: 8, word: "Taken!" }); patchHealth((s) => ({ ...s, meds: s.meds.map((x) => (x.id === m.id ? { ...x, done: !x.done } : x)) })); }} aria-label={m.done ? `Mark ${m.name} not taken` : `Mark ${m.name} taken`}>
              {m.done && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
            </button>
            <div className="min-w-0 flex-1">
              <p className={`truncate text-[14px] font-semibold ${m.done ? "text-[var(--dl-ink-3)] line-through" : ""}`}>{m.name}</p>
              <p className="text-[12px] text-[var(--dl-ink-3)] tabular-nums">{m.dose} · {m.time}</p>
            </div>
            <button aria-label="Remove medication" onClick={() => patchHealth((s) => ({ ...s, meds: s.meds.filter((x) => x.id !== m.id) }))} className="opacity-0 transition-opacity group-hover:opacity-100">
              <Trash2 className="h-3.5 w-3.5 text-[var(--dl-ink-3)] hover:text-[var(--dl-coral)]" />
            </button>
          </div>
        ))}
      </div>
      <form onSubmit={addMed} className="mt-auto grid gap-2 pt-4 sm:grid-cols-[1.2fr_0.9fr_92px_auto]">
        <input className="dl-input h-9" placeholder="Supplement or med…" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="dl-input h-9" placeholder="Dose" value={dose} onChange={(e) => setDose(e.target.value)} />
        <input type="time" className="dl-input h-9" value={time} onChange={(e) => setTime(e.target.value)} />
        <button className="dl-btn dl-btn-sm dl-btn-primary h-9 px-3" disabled={!name.trim()}>Add</button>
      </form>
    </Panel>
  );
}
