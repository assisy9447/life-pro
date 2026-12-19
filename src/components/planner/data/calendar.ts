"use client";

import { registerStore } from "../kv";
import type { Tone } from "../store";

/**
 * Calendar: your own events, plus everything other pages already know
 * (today's blocks, trips, birthdays, bills) gathered into one view.
 */
export type Kind = "me" | "work" | "family" | "health" | "money" | "trip";

export const KINDS: { id: Kind; label: string; tone: Tone }[] = [
  { id: "work", label: "Work", tone: "blue" },
  { id: "me", label: "Me", tone: "violet" },
  { id: "family", label: "Family", tone: "pink" },
  { id: "health", label: "Health", tone: "green" },
  { id: "money", label: "Money", tone: "sun" },
  { id: "trip", label: "Trips", tone: "coral" },
];
export const KIND_TONE = Object.fromEntries(KINDS.map((k) => [k.id, k.tone])) as Record<Kind, Tone>;

export interface CalEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  start?: number; // minutes; missing = all day
  end?: number;
  kind: Kind;
  where?: string;
  weekly?: boolean; // repeats on this weekday
  task?: boolean; // a to-do with a date: shows a checkbox
  done?: boolean;
}

export interface CalendarState {
  events: CalEvent[];
}

export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const rel = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return iso(d);
};
const h = (hh: number, mm = 0) => hh * 60 + mm;

// Seeded around today so the month always looks lived in.
const SEED: CalendarState = {
  events: [
    { id: "e1", title: "Spanish class", date: rel(-3), start: h(19), end: h(20), kind: "me", where: "Instituto", weekly: true },
    { id: "e2", title: "Kiki's swim class", date: rel(1), start: h(18), end: h(19), kind: "family", where: "Leisure centre", weekly: true },
    { id: "e3", title: "Team stand-up", date: rel(-4), start: h(9, 30), end: h(9, 45), kind: "work", weekly: true },
    { id: "e4", title: "Pottery class", date: rel(2), start: h(10), end: h(12), kind: "me", where: "Clay House" },
    { id: "e5", title: "Dentist check-up", date: rel(4), start: h(9, 30), end: h(10), kind: "health", where: "Dr Okafor" },
    { id: "e6", title: "Team holiday lunch", date: rel(5), start: h(12, 30), end: h(14), kind: "work", where: "Osteria Nove" },
    { id: "e7", title: "Christmas at Rosa's", date: rel(7), kind: "family", where: "Brighton" },
    { id: "e8", title: "Long run 18k", date: rel(9), start: h(7), end: h(9), kind: "health", where: "Riverside" },
    { id: "e9", title: "New Year's Eve dinner", date: rel(13), start: h(19, 30), end: h(23), kind: "family" },
    { id: "e10", title: "Quarterly review", date: rel(19), start: h(10), end: h(11, 30), kind: "work" },
    { id: "e11", title: "Parents' evening", date: rel(21), start: h(17), end: h(18), kind: "family", where: "Kiki's school" },
    { id: "e12", title: "Car service", date: rel(-6), start: h(8, 30), end: h(9), kind: "money", where: "Garage" },
    { id: "e13", title: "Coffee with Priya", date: rel(-2), start: h(16), end: h(17), kind: "me", where: "Café Lumen" },
    { id: "e14", title: "Book club", date: rel(11), start: h(19), end: h(21), kind: "me", where: "Ana's flat" },
    { id: "e16", title: "Renew passport", date: rel(6), kind: "me", task: true },
    { id: "e17", title: "Send Goa packing list", date: rel(1), kind: "trip", task: true },
    { id: "e15", title: "Pitch to Northwind", date: rel(3), start: h(14), end: h(15), kind: "work", where: "Video call" },
  ],
};

export const calendarStore = registerStore<CalendarState>("dayline_calendar_v1", SEED);
