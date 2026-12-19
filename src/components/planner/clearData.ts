"use client";

import { clearDay } from "./store";
import { calendarStore } from "./data/calendar";
import { EMPTY_HEALTH, healthStore } from "./data/health";
import { moneyStore } from "./data/money";
import { libraryStore } from "./data/library";
import { journalStore } from "./data/journal";
import { reviewStore } from "./data/review";
import { plansStore } from "./data/plans";
import { familyStore } from "./data/family";

/** Wipe every store to a clean empty starting state (0 progress). */
export function clearAllData() {
  clearDay();
  calendarStore.update(() => ({ events: [] }));
  healthStore.update((s) => ({
    ...EMPTY_HEALTH,
    water: { glasses: 0, goal: s.water?.goal || 8, last: 0 },
    steps: { today: 0, goal: s.steps?.goal || 8000, week: [0, 0, 0, 0, 0, 0, 0] },
    activity: { activeMin: 0, activeMinGoal: s.activity?.activeMinGoal || 90, calories: 0, caloriesGoal: s.activity?.caloriesGoal || 500 },
    mindfulness: { minutes: 0, goal: s.mindfulness?.goal || 15 },
    nutrition: { kcalGoal: s.nutrition?.kcalGoal || 2000, foods: [] },
    widgets: s.widgets?.length ? s.widgets : EMPTY_HEALTH.widgets,
  }));
  moneyStore.update((s) => ({
    dailyBudget: s.dailyBudget || 60,
    monthBudget: s.monthBudget || 2400,
    jars: [],
    spends: [],
    bills: [],
    months: s.months.map((m) => ({ ...m, spent: 0 })),
    cleared: true,
  }));
  try {
    localStorage.setItem("vaultline_demo_accounts_v1", "[]");
    localStorage.setItem("vaultline_demo_entries_v1", "[]");
    window.dispatchEvent(new Event("dayline:clear-ledger-pro"));
  } catch {
    // ignore
  }
  libraryStore.update((s) => ({
    books: [],
    currentId: null,
    queue: [],
    goal: 12,
    readBefore: 0,
    pace: 0,
    pagesLog: Array(14).fill(0),
    heat: Array(84).fill(0),
    learn: {
      ...s.learn,
      lesson: 1,
      streak: 0,
      week: Array(7).fill(false),
      doneToday: false,
      xp: 0,
      idx: 0,
    },
  }));
  journalStore.update(() => ({
    v: 1,
    days: {},
    entries: [],
    focusWeek: [0, 0, 0, 0, 0, 0, 0],
  }));
  reviewStore.update(() => ({ reviews: [] }));
  plansStore.update(() => ({ goals: [], trips: [], week: [], monthly: Array(12).fill(0) }));
  familyStore.update(() => ({
    people: [],
    rota: [],
    birthdays: [],
    wheel: [],
    friends: [],
    plants: [],
    chores: [],
    groceries: [],
    week: {},
  }));
}
