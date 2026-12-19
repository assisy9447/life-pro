"use client";

import { registerStore } from "../kv";
import { moneyStore } from "./money";
import type { Tone } from "../store";

/** Plans: the year's goals, upcoming trips and events, and the week board. */

export interface Milestone {
  id: string;
  title: string;
  done: boolean;
}

export interface Goal {
  id: string;
  name: string;
  short?: string; // label on the mountain flag
  tone: Tone;
  why: string;
  milestones: Milestone[];
  notes?: string;
  habits?: string[]; // habit ids from the Today page that feed this goal
  due?: string; // YYYY-MM-DD
  jar?: string; // a Money savings jar this goal tracks
}

/** Default links between goals and Today's habits, for saved data without them. */
export const GOAL_HABITS: Record<string, string[]> = { g1: ["h3", "h6"], g2: ["h2", "h5"], g3: [], g4: ["h2"] };
export const GOAL_DUE: Record<string, string> = { g1: "2027-03-14", g2: "2027-06-30", g3: "2027-08-01", g4: "2027-05-01" };

export interface Trip {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD
  place: string;
  scene: "beach" | "city" | "race";
  tone: Tone;
  list: { id: string; text: string; done: boolean }[];
}

export interface WeekItem {
  id: string;
  title: string;
  day: number; // 0 = Monday
  tone: Tone;
}

export interface PlansState {
  goals: Goal[];
  trips: Trip[];
  week: WeekItem[];
  /** Milestones ticked per month, Jan..Dec, for the chart. */
  monthly: number[];
}

const m = (id: string, title: string, done = false): Milestone => ({ id, title, done });

export const SEED: PlansState = {
  goals: [
    {
      id: "g1",
      short: "Half marathon",
      name: "Run a half marathon",
      tone: "green",
      why: "Feel strong at 35",
      milestones: [m("g1a", "Run 5k without stopping", true), m("g1b", "Run 10k", true), m("g1c", "Sign up for the race", true), m("g1d", "Long run of 18k"), m("g1e", "Race day")],
    },
    {
      id: "g2",
      short: "First draft",
      name: "Write the first draft",
      tone: "violet",
      why: "The harbour book, finally",
      milestones: [m("g2a", "Outline all chapters", true), m("g2b", "Chapters 1–2", true), m("g2c", "Chapters 3–5"), m("g2d", "Chapters 6–9"), m("g2e", "Print and read it")],
    },
    {
      id: "g3",
      short: "Bali fund",
      name: "Save for Bali",
      tone: "sky",
      why: "Three weeks, no laptop",
      jar: "j1",
      milestones: [m("g3a", "Open the savings jar", true), m("g3b", "Reach 25%", true), m("g3c", "Reach 50%", true), m("g3d", "Book flights"), m("g3e", "Reach 100%")],
    },
    {
      id: "g4",
      short: "Spanish",
      name: "Learn Spanish basics",
      tone: "coral",
      why: "Order dinner without pointing",
      milestones: [m("g4a", "30-day streak", true), m("g4b", "Finish unit 1"), m("g4c", "First conversation class"), m("g4d", "Watch a film without subtitles")],
    },
  ],
  trips: [
    {
      id: "t1",
      name: "Goa trip",
      date: "2027-01-10",
      place: "Palolem, Goa",
      scene: "beach",
      tone: "sky",
      list: [
        { id: "t1a", text: "Book the train", done: true },
        { id: "t1b", text: "Sunscreen + hat", done: false },
        { id: "t1c", text: "Swimsuits", done: true },
        { id: "t1d", text: "Download offline maps", done: false },
        { id: "t1e", text: "Ask Leo to water plants", done: false },
      ],
    },
    {
      id: "t2",
      name: "Ana's wedding",
      date: "2027-02-06",
      place: "Udaipur",
      scene: "city",
      tone: "pink",
      list: [
        { id: "t2a", text: "Pick the outfit", done: true },
        { id: "t2b", text: "Gift: ceramics set", done: false },
        { id: "t2c", text: "Write the toast", done: false },
        { id: "t2d", text: "Book the hotel", done: true },
      ],
    },
    {
      id: "t3",
      name: "Half marathon",
      date: "2027-03-14",
      place: "Riverside 21k",
      scene: "race",
      tone: "green",
      list: [
        { id: "t3a", text: "New running shoes", done: true },
        { id: "t3b", text: "Long run 16k", done: false },
        { id: "t3c", text: "Collect the bib", done: false },
        { id: "t3d", text: "Plan race-day breakfast", done: false },
      ],
    },
  ],
  week: [
    { id: "w1", title: "Gym: legs", day: 0, tone: "green" },
    { id: "w2", title: "Pitch deck draft", day: 0, tone: "blue" },
    { id: "w3", title: "Call Mum", day: 1, tone: "pink" },
    { id: "w4", title: "Chapter 3", day: 1, tone: "violet" },
    { id: "w5", title: "Design review", day: 2, tone: "blue" },
    { id: "w6", title: "Long run 14k", day: 3, tone: "green" },
    { id: "w7", title: "Pay rent", day: 3, tone: "sun" },
    { id: "w8", title: "Lunch with Ana", day: 4, tone: "coral" },
    { id: "w9", title: "Deep work", day: 4, tone: "blue" },
    { id: "w10", title: "Yoga", day: 4, tone: "pink" },
    { id: "w11", title: "Farmers market", day: 5, tone: "sun" },
    { id: "w12", title: "Plan next week", day: 6, tone: "ink" },
  ],
  monthly: [2, 3, 1, 4, 3, 5, 2, 4, 6, 3, 5, 3],
};

export const plansStore = registerStore<PlansState>("dayline_plans_v1", SEED);

/** Progress 0..1. A savings goal reads its Money jar, so both pages always agree. */
export const goalPct = (g: Goal) => {
  const jar = g.jar ? moneyStore.get().jars.find((j) => j.id === g.jar) : undefined;
  if (jar) return Math.min(1, jar.saved / Math.max(1, jar.goal));
  return g.milestones.filter((x) => x.done).length / Math.max(1, g.milestones.length);
};

export function daysUntil(date: string, from = new Date()) {
  const d = new Date(date + "T00:00:00");
  const f = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  return Math.round((d.getTime() - f.getTime()) / 86_400_000);
}

/** For the Today page: the next trip and overall goal progress (0–100). */
export function plansSummary(s: PlansState) {
  const upcoming = s.trips
    .map((t) => ({ name: t.name, days: daysUntil(t.date) }))
    .filter((t) => t.days >= 0)
    .sort((a, b) => a.days - b.days)[0] ?? null;
  const all = s.goals.flatMap((g) => g.milestones);
  const goalsPct = Math.round((all.filter((x) => x.done).length / Math.max(1, all.length)) * 100);
  return { nextTrip: upcoming, goalsPct };
}
