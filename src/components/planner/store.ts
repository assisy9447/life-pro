"use client";

import { useSyncExternalStore } from "react";
import { registerSyncHandler, scheduleCloudPush } from "../../lib/cloudSync";

/**
 * Everything the planner knows about your day, kept in localStorage.
 * Edit SEED below to change the demo day a new visitor sees.
 */

export type Tone = "blue" | "violet" | "coral" | "green" | "sun" | "sky" | "pink" | "ink";

export interface Block {
  id: string;
  title: string;
  start: number; // minutes from midnight
  end: number;
  tone: Tone;
  where?: string;
  notes?: string;
  steps?: Step[];
  done?: boolean;
}

export interface Step {
  id: string;
  text: string;
  done: boolean;
}

export interface Task {
  id: string;
  title: string;
  done: boolean;
  top: boolean; // one of today's top three
  tag?: string;
  tone: Tone;
  mins?: number;
  notes?: string;
  steps?: Step[];
}

export interface Habit {
  id: string;
  name: string;
  icon: "droplet" | "book" | "run" | "leaf" | "moon" | "pen";
  tone: Tone;
  goal: string;
  week: boolean[]; // Mon..Sun, this week
  streak: number;
}

export interface Note {
  id: string;
  text: string;
  at: string; // HH:MM
}

export interface DayState {
  v: 1;
  name: string;
  blocks: Block[];
  tasks: Task[];
  habits: Habit[];
  notes: Note[];
  mood: number | null;
  focus: { done: number; goal: number; length: number };
}

const h = (hh: number, mm = 0) => hh * 60 + mm;

export const SEED: DayState = {
  v: 1,
  name: "Maya",
  blocks: [
    { id: "b1", title: "Morning run", start: h(7), end: h(7, 45), tone: "green", where: "Riverside loop" },
    { id: "b2", title: "Deep work: pitch deck", start: h(9), end: h(11), tone: "blue", where: "Focus mode", notes: "Open with the customer quote. Keep it to 12 slides.", steps: [{ id: "s1", text: "Story outline", done: true }, { id: "s2", text: "Customer quote slide", done: false }, { id: "s3", text: "Pricing slide", done: false }, { id: "s4", text: "Send draft to Leo", done: false }] },
    { id: "b3", title: "Design review", start: h(11, 30), end: h(12, 15), tone: "violet", where: "Studio · 4 people", notes: "Bring the new onboarding screens.", steps: [{ id: "s1", text: "Print the flows", done: false }, { id: "s2", text: "Ask about the empty states", done: false }] },
    { id: "b4", title: "Lunch with Ana", start: h(13), end: h(14), tone: "coral", where: "Café Lumen", notes: "Ask about the ceramics class for her birthday." },
    { id: "b5", title: "Inbox + admin", start: h(14, 30), end: h(15, 15), tone: "sun" },
    { id: "b6", title: "Write chapter 3", start: h(16), end: h(17, 30), tone: "sky", where: "Library" },
    { id: "b7", title: "Yoga", start: h(18, 30), end: h(19, 30), tone: "pink", where: "Flow studio" },
    { id: "b8", title: "Read + wind down", start: h(21), end: h(22), tone: "ink" },
  ],
  tasks: [
    { id: "t1", title: "Finish the pitch deck story", done: false, top: true, tag: "Work", tone: "blue", mins: 90, notes: "Three acts: problem, the turn, the ask.", steps: [{ id: "s1", text: "Problem in one line", done: true }, { id: "s2", text: "Pick the hero chart", done: false }, { id: "s3", text: "Write the ask", done: false }] },
    { id: "t2", title: "Send invoice to Northwind", done: true, top: true, tag: "Money", tone: "green", mins: 10 },
    { id: "t3", title: "Book dentist for January", done: false, top: true, tag: "Health", tone: "coral", mins: 5, notes: "Dr Okafor, 020 7946 0321. Mornings are best." },
    { id: "t4", title: "Reply to Leo about the trip", done: false, top: false, tag: "Life", tone: "pink", mins: 10 },
    { id: "t5", title: "Order printer ink", done: false, top: false, tag: "Home", tone: "sun", mins: 5 },
    { id: "t6", title: "Outline next week's posts", done: false, top: false, tag: "Work", tone: "violet", mins: 30 },
    { id: "t7", title: "Water the plants", done: true, top: false, tag: "Home", tone: "sky", mins: 5 },
  ],
  habits: [
    { id: "h1", name: "Water", icon: "droplet", tone: "sky", goal: "8 glasses", week: [true, true, true, true, false, false, false], streak: 12 },
    { id: "h2", name: "Read", icon: "book", tone: "violet", goal: "20 pages", week: [true, true, false, true, false, false, false], streak: 2 },
    { id: "h3", name: "Move", icon: "run", tone: "green", goal: "30 minutes", week: [true, false, true, true, false, false, false], streak: 3 },
    { id: "h4", name: "Breathe", icon: "leaf", tone: "pink", goal: "10 minutes", week: [true, true, true, true, false, false, false], streak: 21 },
    { id: "h5", name: "Journal", icon: "pen", tone: "sun", goal: "3 lines", week: [false, true, true, false, false, false, false], streak: 0 },
    { id: "h6", name: "Sleep by 11", icon: "moon", tone: "ink", goal: "Lights out", week: [true, true, false, true, false, false, false], streak: 1 },
  ],
  notes: [
    { id: "n1", text: "Deck: open with the customer quote, not the chart.", at: "08:12" },
    { id: "n2", text: "Ana's birthday is the 29th. Ceramics class voucher?", at: "08:40" },
    { id: "n3", text: "Chapter 3 ends at the harbour. Keep it short.", at: "09:05" },
  ],
  mood: null,
  focus: { done: 2, goal: 6, length: 25 },
};

const KEY = "dayline_planner_v1";

let state: DayState = SEED;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as DayState;
      if (s && s.v === 1) state = s;
    }
  } catch {
    /* keep the seed */
  }
}

function applyDayLocal(next: DayState) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage full or blocked: still works for this visit */
  }
  listeners.forEach((l) => l());
}

export function update(fn: (s: DayState) => DayState) {
  load();
  applyDayLocal(fn(state));
  scheduleCloudPush(KEY, state);
}

registerSyncHandler(KEY, {
  getSnapshot: () => {
    load();
    return state;
  },
  applyRemote: (remote) => {
    loaded = true;
    if (remote && typeof remote === "object") {
      const incoming = remote as Partial<DayState>;
      applyDayLocal({ ...SEED, ...incoming, v: 1 });
    }
  },
});

export function resetDay() {
  update(() => SEED);
}

export function clearDay() {
  update((s) => ({
    v: 1,
    name: s.name || "Friend",
    blocks: [],
    tasks: [],
    habits: [],
    notes: [],
    mood: null,
    focus: { done: 0, goal: 6, length: s.focus.length || 25 },
  }));
}

export function subscribeDay(l: () => void) {
  return subscribe(l);
}

export function getDay() {
  load();
  return state;
}

function subscribe(l: () => void) {
  load();
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useDay(): DayState | null {
  return useSyncExternalStore(
    subscribe,
    () => {
      load();
      return state;
    },
    () => null,
  );
}

export const uid = () => Math.random().toString(36).slice(2, 9);

export const fmt = (m: number) => {
  const hh = Math.floor(m / 60);
  const mm = Math.round(m % 60);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
};

/** Tile gradients and ink colours, shared by every card. */
export const TONE: Record<Tone, { bg: string; ink: string; soft: string }> = {
  blue: { bg: "linear-gradient(150deg, #4f6bff 0%, #2f45d6 100%)", ink: "var(--dl-tone-blue)", soft: "var(--dl-soft-blue)" },
  violet: { bg: "linear-gradient(150deg, #9a7dff 0%, #6a4ae8 100%)", ink: "var(--dl-tone-violet)", soft: "var(--dl-soft-violet)" },
  coral: { bg: "linear-gradient(150deg, #ff8fa6 0%, #e5486a 100%)", ink: "var(--dl-tone-coral)", soft: "var(--dl-soft-coral)" },
  green: { bg: "linear-gradient(150deg, #2fd39a 0%, #0e9f6e 100%)", ink: "var(--dl-tone-green)", soft: "var(--dl-soft-green)" },
  sky: { bg: "linear-gradient(150deg, #5ec8ff 0%, #1d8fe1 100%)", ink: "var(--dl-tone-sky)", soft: "var(--dl-soft-sky)" },
  sun: { bg: "linear-gradient(150deg, #ffd25e 0%, #f5a700 100%)", ink: "var(--dl-tone-sun)", soft: "var(--dl-soft-sun)" },
  pink: { bg: "linear-gradient(150deg, #ff9ccf 0%, #e0559b 100%)", ink: "var(--dl-tone-pink)", soft: "var(--dl-soft-pink)" },
  ink: { bg: "linear-gradient(150deg, #3a4370 0%, #0e1530 100%)", ink: "var(--dl-tone-ink)", soft: "var(--dl-soft-ink)" },
};

/**
 * "gym 6pm", "call mum at 10:30", "dentist 14:00-15:00" become timeline
 * blocks; anything without a time becomes a task.
 */
export function parseDump(text: string): { kind: "block"; block: Omit<Block, "id"> } | { kind: "task"; task: Omit<Task, "id"> } {
  const t = text.trim();
  const re = /(?:\bat\s+)?\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?(?:\s*[-–to]+\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?)?\b/i;
  const m = t.match(re);
  const valid = m && (m[2] || m[3]);
  if (m && valid) {
    const toMin = (hh: string, mm?: string, ap?: string) => {
      let H = Number(hh) % 24;
      if (ap) {
        const pm = ap.toLowerCase() === "pm";
        if (pm && H < 12) H += 12;
        if (!pm && H === 12) H = 0;
      }
      return H * 60 + (mm ? Number(mm) : 0);
    };
    const start = toMin(m[1], m[2], m[3]);
    const end = m[4] ? toMin(m[4], m[5], m[6] || m[3]) : start + 60;
    const title = t.replace(m[0], "").replace(/\s{2,}/g, " ").replace(/\s+(at|from)$/i, "").trim() || "New block";
    const tones: Tone[] = ["blue", "violet", "coral", "green", "sky", "sun", "pink"];
    return { kind: "block", block: { title: title[0].toUpperCase() + title.slice(1), start, end: Math.max(end, start + 15), tone: tones[start % tones.length] } };
  }
  return { kind: "task", task: { title: t[0].toUpperCase() + t.slice(1), done: false, top: false, tag: "Inbox", tone: "violet" } };
}
