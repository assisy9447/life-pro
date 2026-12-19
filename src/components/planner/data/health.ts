"use client";

import { registerStore } from "../kv";

/**
 * Health: Samsung Health-style tracking across activity, sleep, vitals,
 * nutrition, body composition, stress, mindfulness, and medications.
 * Edit SEED to change the demo a new visitor sees.
 */

export type Muscle = "shoulders" | "chest" | "arms" | "core" | "back" | "legs";

export type WidgetId =
  | "water"
  | "gym"
  | "steps"
  | "sleep"
  | "plate"
  | "meals"
  | "energy"
  | "activity"
  | "heartRate"
  | "stress"
  | "vitals"
  | "food"
  | "body"
  | "meds";

export type WidgetCategory = "activity" | "vitals" | "wellness";

export interface WidgetMeta {
  id: WidgetId;
  title: string;
  desc: string;
  category: WidgetCategory;
  span?: "full" | "half" | "third" | "twoThird";
}

export const WIDGET_META: WidgetMeta[] = [
  { id: "water", title: "Water bottle", desc: "Interactive glass bottle, ml tracker, and 8 daily droplets", category: "wellness", span: "third" },
  { id: "gym", title: "Gym & muscles", desc: "Sets, 60s rest timer, quick workouts, and hoverable muscle map", category: "activity", span: "twoThird" },
  { id: "steps", title: "Steps trail", desc: "Lighthouse hill trail and 7-day rounded step bars", category: "activity", span: "half" },
  { id: "sleep", title: "Sleep arc", desc: "Draggable moon & sun arc and 7-night starry constellation", category: "wellness", span: "half" },
  { id: "plate", title: "Today's plate", desc: "Interactive 4-quadrant portion plate and category bars", category: "wellness", span: "half" },
  { id: "meals", title: "This week's meals", desc: "Day meal cards and auto-generated grocery checklist", category: "wellness", span: "half" },
  { id: "energy", title: "Energy score", desc: "Samsung Health readiness gauge from sleep, activity, water & stress", category: "wellness", span: "half" },
  { id: "activity", title: "Daily activity", desc: "Three-ring heart for steps, active time, and active calories", category: "activity", span: "half" },
  { id: "heartRate", title: "Heart rate", desc: "BPM readout, resting rate, range bar, and hourly curve", category: "vitals", span: "half" },
  { id: "stress", title: "Stress & breathing", desc: "Stress meter, 4-second guided breathing pacer, and calm minutes", category: "wellness", span: "half" },
  { id: "vitals", title: "Blood oxygen & pressure", desc: "SpO₂ saturation and systolic/diastolic BP log", category: "vitals", span: "half" },
  { id: "body", title: "Body composition", desc: "Weight, height, body fat %, muscle mass, and BMI", category: "vitals", span: "half" },
  { id: "food", title: "Calorie & food log", desc: "Daily calorie budget, macro split, and meal entries", category: "wellness", span: "half" },
  { id: "meds", title: "Medications", desc: "Daily vitamins, supplements, and prescription checklist", category: "vitals", span: "half" },
];

export const DEFAULT_WIDGETS: WidgetId[] = WIDGET_META.map((w) => w.id);

export type WorkoutType = "run" | "walk" | "cycle" | "swim" | "yoga" | "strength";

export interface LoggedWorkout {
  id: string;
  type: WorkoutType;
  name: string;
  minutes: number;
  calories: number;
  at: string;
}

export interface FoodEntry {
  id: string;
  name: string;
  kcal: number;
  carbs: number;
  protein: number;
  fat: number;
  meal: "Breakfast" | "Lunch" | "Dinner" | "Snack";
  at: string;
}

export interface Medication {
  id: string;
  name: string;
  dose: string;
  time: string;
  done: boolean;
}

export interface Exercise {
  id: string;
  name: string;
  sets: number;
  reps: string;
  done: number;
  muscles: Muscle[];
}

export interface Meal {
  id: string;
  day: number; // 0 = Monday
  name: string;
  items: string[];
  on: boolean;
}

export interface HealthState {
  v: 1;
  water: { glasses: number; goal: number; last: number };
  workout: { name: string; exercises: Exercise[] };
  trainedThisWeek: Partial<Record<Muscle, string[]>>;
  steps: { today: number; goal: number; week: number[] };
  sleep: { bed: number; wake: number; nights: number[] };
  plate: { veg: number; protein: number; grains: number; fruit: number };
  meals: Meal[];
  bought: string[];
  activity: { activeMin: number; activeMinGoal: number; calories: number; caloriesGoal: number };
  recentWorkouts: LoggedWorkout[];
  heartRate: { current: number; resting: number; min: number; max: number; history: number[] };
  stress: { level: number; history: number[] };
  mindfulness: { minutes: number; goal: number };
  spo2: { value: number; updatedAt: string };
  bp: { systolic: number; diastolic: number; updatedAt: string };
  body: { weightKg: number; heightCm: number; bodyFatPct: number; muscleKg: number };
  nutrition: { kcalGoal: number; foods: FoodEntry[] };
  meds: Medication[];
  widgets: WidgetId[];
}

export const PLATE_GOAL = { veg: 3, protein: 2, grains: 2, fruit: 2 };

export const SEED: HealthState = {
  v: 1,
  water: { glasses: 3, goal: 8, last: 8 * 60 + 50 },
  workout: {
    name: "Upper body + core",
    exercises: [
      { id: "e1", name: "Push-ups", sets: 3, reps: "12 reps", done: 3, muscles: ["chest", "arms"] },
      { id: "e2", name: "Dumbbell press", sets: 3, reps: "10 × 8 kg", done: 1, muscles: ["shoulders", "arms"] },
      { id: "e3", name: "Bent-over row", sets: 3, reps: "10 × 10 kg", done: 0, muscles: ["back", "arms"] },
      { id: "e4", name: "Plank", sets: 3, reps: "45 sec", done: 0, muscles: ["core"] },
      { id: "e5", name: "Goblet squat", sets: 2, reps: "12 × 12 kg", done: 0, muscles: ["legs", "core"] },
    ],
  },
  trainedThisWeek: { legs: ["Mon"], core: ["Mon", "Wed"], back: ["Wed"] },
  steps: { today: 4280, goal: 8000, week: [6240, 8410, 5120, 9830, 4280, 0, 0] },
  sleep: { bed: 23 * 60 + 15, wake: 6 * 60 + 45, nights: [6.4, 7.3, 8.1, 5.8, 7.6, 6.9, 7.5] },
  plate: { veg: 1, protein: 1, grains: 1, fruit: 0 },
  meals: [
    { id: "m1", day: 0, name: "Lentil soup", items: ["Red lentils", "Carrots", "Onions", "Lemons"], on: true },
    { id: "m2", day: 1, name: "Chickpea curry", items: ["Chickpeas", "Spinach", "Coconut milk", "Rice", "Onions"], on: true },
    { id: "m3", day: 2, name: "Pasta primavera", items: ["Pasta", "Courgette", "Peas", "Parmesan"], on: true },
    { id: "m4", day: 3, name: "Salmon + greens", items: ["Salmon", "Broccoli", "Lemons", "Potatoes"], on: true },
    { id: "m5", day: 4, name: "Veggie tacos", items: ["Tortillas", "Black beans", "Avocados", "Tomatoes"], on: true },
    { id: "m6", day: 5, name: "Shakshuka", items: ["Eggs", "Tomatoes", "Peppers", "Bread"], on: false },
    { id: "m7", day: 6, name: "Roast + veg", items: ["Chicken", "Potatoes", "Carrots", "Broccoli"], on: false },
  ],
  bought: ["Red lentils", "Carrots", "Onions"],
  activity: { activeMin: 48, activeMinGoal: 90, calories: 315, caloriesGoal: 500 },
  recentWorkouts: [
    { id: "w1", type: "walk", name: "Morning walk", minutes: 28, calories: 135, at: "07:20" },
    { id: "w2", type: "strength", name: "Upper body warmup", minutes: 20, calories: 180, at: "09:15" },
  ],
  heartRate: { current: 72, resting: 58, min: 52, max: 128, history: [58, 56, 61, 88, 112, 79, 74, 72] },
  stress: { level: 34, history: [28, 36, 48, 32, 34] },
  mindfulness: { minutes: 10, goal: 15 },
  spo2: { value: 98, updatedAt: "08:10" },
  bp: { systolic: 118, diastolic: 76, updatedAt: "08:15" },
  body: { weightKg: 71.4, heightCm: 174, bodyFatPct: 19.2, muscleKg: 32.8 },
  nutrition: {
    kcalGoal: 2100,
    foods: [
      { id: "f1", name: "Oats with berries & almonds", kcal: 380, carbs: 58, protein: 14, fat: 10, meal: "Breakfast", at: "08:15" },
      { id: "f2", name: "Paneer wrap & salad", kcal: 540, carbs: 49, protein: 28, fat: 24, meal: "Lunch", at: "13:10" },
      { id: "f3", name: "Greek yogurt & banana", kcal: 210, carbs: 32, protein: 12, fat: 4, meal: "Snack", at: "16:30" },
    ],
  },
  meds: [
    { id: "med1", name: "Vitamin D3", dose: "2000 IU", time: "08:30", done: true },
    { id: "med2", name: "Omega-3", dose: "1000 mg", time: "13:30", done: false },
    { id: "med3", name: "Magnesium", dose: "300 mg", time: "21:30", done: false },
  ],
  widgets: DEFAULT_WIDGETS,
};

export const EMPTY_HEALTH: HealthState = {
  v: 1,
  water: { glasses: 0, goal: 8, last: 0 },
  workout: { name: "Today's workout", exercises: [] },
  trainedThisWeek: {},
  steps: { today: 0, goal: 8000, week: [0, 0, 0, 0, 0, 0, 0] },
  sleep: { bed: 23 * 60, wake: 7 * 60, nights: [0, 0, 0, 0, 0, 0, 0] },
  plate: { veg: 0, protein: 0, grains: 0, fruit: 0 },
  meals: [],
  bought: [],
  activity: { activeMin: 0, activeMinGoal: 90, calories: 0, caloriesGoal: 500 },
  recentWorkouts: [],
  heartRate: { current: 0, resting: 0, min: 0, max: 0, history: [] },
  stress: { level: 0, history: [] },
  mindfulness: { minutes: 0, goal: 15 },
  spo2: { value: 0, updatedAt: "" },
  bp: { systolic: 0, diastolic: 0, updatedAt: "" },
  body: { weightKg: 0, heightCm: 0, bodyFatPct: 0, muscleKg: 0 },
  nutrition: { kcalGoal: 2000, foods: [] },
  meds: [],
  widgets: DEFAULT_WIDGETS,
};

/** Ensures older localStorage snapshots have every Samsung Health field populated safely. */
export function normalizeHealth(raw: Partial<HealthState> | null | undefined): HealthState {
  if (!raw) return SEED;
  return {
    v: 1,
    water: raw.water ?? SEED.water,
    workout: raw.workout ?? SEED.workout,
    trainedThisWeek: raw.trainedThisWeek ?? SEED.trainedThisWeek,
    steps: raw.steps ?? SEED.steps,
    sleep: raw.sleep ?? SEED.sleep,
    plate: raw.plate ?? SEED.plate,
    meals: Array.isArray(raw.meals) ? raw.meals : SEED.meals,
    bought: Array.isArray(raw.bought) ? raw.bought : SEED.bought,
    activity: raw.activity ?? SEED.activity,
    recentWorkouts: Array.isArray(raw.recentWorkouts) ? raw.recentWorkouts : SEED.recentWorkouts,
    heartRate: raw.heartRate ?? SEED.heartRate,
    stress: raw.stress ?? SEED.stress,
    mindfulness: raw.mindfulness ?? SEED.mindfulness,
    spo2: raw.spo2 ?? SEED.spo2,
    bp: raw.bp ?? SEED.bp,
    body: raw.body ?? SEED.body,
    nutrition: raw.nutrition ?? SEED.nutrition,
    meds: Array.isArray(raw.meds) ? raw.meds : SEED.meds,
    widgets: (() => {
      if (!Array.isArray(raw.widgets) || raw.widgets.length === 0) return DEFAULT_WIDGETS;
      const valid = new Set(DEFAULT_WIDGETS);
      const mapped = raw.widgets
        .map((id) => ((id as string) === "exercise" ? "gym" : id))
        .filter((id): id is WidgetId => valid.has(id));
      return mapped.length > 0 ? Array.from(new Set(mapped)) : DEFAULT_WIDGETS;
    })(),
  };
}

export const healthStore = registerStore<HealthState>("dayline_health_v1", SEED);

export function sleepHours(bed: number, wake: number) {
  const m = (wake - bed + 24 * 60) % (24 * 60);
  return Math.round((m / 60) * 10) / 10;
}

export function computeSleepScore(hours: number) {
  if (hours <= 0) return 0;
  // Peaks around 7.5–8.5 hours
  if (hours >= 7.5 && hours <= 8.5) return Math.round(92 + (1 - Math.abs(hours - 8) * 2) * 6);
  const diff = hours < 7.5 ? 7.5 - hours : hours - 8.5;
  return Math.max(30, Math.round(92 - diff * 16));
}

export function computeBmi(weightKg: number, heightCm: number) {
  if (weightKg <= 0 || heightCm <= 0) return 0;
  const h = heightCm / 100;
  return Math.round((weightKg / (h * h)) * 10) / 10;
}

export function bmiLabel(bmi: number) {
  if (bmi <= 0) return "Not set";
  if (bmi < 18.5) return "Underweight";
  if (bmi < 25) return "Healthy";
  if (bmi < 30) return "Overweight";
  return "Elevated";
}

export function bpCategory(sys: number, dia: number) {
  if (sys <= 0 || dia <= 0) return "Not recorded";
  if (sys < 120 && dia < 80) return "Normal";
  if (sys < 130 && dia < 80) return "Elevated";
  if (sys < 140 || dia < 90) return "Stage 1 high";
  return "High";
}

export function stressLabel(level: number) {
  if (level <= 0) return "Not logged";
  if (level <= 35) return "Low";
  if (level <= 65) return "Moderate";
  return "High";
}

export function computeEnergyScore(raw: HealthState) {
  const h = normalizeHealth(raw);
  const hasAnyData =
    h.steps.today > 0 ||
    h.activity.activeMin > 0 ||
    h.activity.calories > 0 ||
    h.water.glasses > 0 ||
    h.sleep.nights.some((n) => n > 0) ||
    h.stress.level > 0;
  if (!hasAnyData) {
    return { score: 0, label: "No data", sleepPart: 0, activityPart: 0, hydrationPart: 0, stressPart: 0 };
  }
  const slept = h.sleep.nights.some((n) => n > 0) ? sleepHours(h.sleep.bed, h.sleep.wake) : 0;
  const sleepPart = computeSleepScore(slept);
  const stepRatio = Math.min(1, h.steps.today / Math.max(1, h.steps.goal));
  const minRatio = Math.min(1, h.activity.activeMin / Math.max(1, h.activity.activeMinGoal));
  const activityPart = Math.round(((stepRatio + minRatio) / 2) * 100);
  const hydrationPart = Math.round(Math.min(1, h.water.glasses / Math.max(1, h.water.goal)) * 100);
  const stressPart = h.stress.level > 0 ? Math.max(10, 100 - h.stress.level) : 70;
  const score = Math.round(sleepPart * 0.35 + activityPart * 0.3 + hydrationPart * 0.15 + stressPart * 0.2);
  const label = score >= 80 ? "Excellent" : score >= 65 ? "Good" : score >= 45 ? "Fair" : "Take it easy";
  return { score, label, sleepPart, activityPart, hydrationPart, stressPart };
}

export function healthSummary(raw: HealthState) {
  const s = normalizeHealth(raw);
  const workoutTotal = s.workout.exercises.reduce((n, e) => n + e.sets, 0);
  const workoutDone = s.workout.exercises.reduce((n, e) => n + Math.min(e.done, e.sets), 0);
  return {
    glasses: s.water.glasses,
    glassGoal: s.water.goal,
    steps: s.steps.today,
    stepGoal: s.steps.goal,
    sleepHours: sleepHours(s.sleep.bed, s.sleep.wake),
    workoutDone,
    workoutTotal,
  };
}
