"use client";

import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  BookOpen,
  CalendarDays,
  HeartPulse,
  House,
  Landmark,
  MoonStar,
  NotebookPen,
  PenLine,
  Plus,
  Settings,
  SunMoon,
  Wallet,
  X,
} from "lucide-react";
import type { View } from "./Planner";
import PWAInstallButton from "../pwa/PWAInstallButton";

export interface TabItem {
  id: View;
  label: string;
  sub: string;
  letter: string;
  Icon: typeof House;
  tint: string;
}

/** All app tabs arranged alphabetically (Niagara-style A–Z edge index). */
export const ALL_TABS: TabItem[] = [
  { id: "activities", label: "Activities", sub: "Strava workouts & routes", letter: "A", Icon: Activity, tint: "#FC4C02" },
  { id: "calendar", label: "Calendar", sub: "Schedule & events", letter: "C", Icon: CalendarDays, tint: "#3b82f6" },
  { id: "health", label: "Health", sub: "Vitals, rings & gym", letter: "H", Icon: HeartPulse, tint: "#10b981" },
  { id: "journal", label: "Journal", sub: "Notes & daily gratitude", letter: "J", Icon: PenLine, tint: "#e0559b" },
  { id: "ledger", label: "Ledger Pro", sub: "Trading & prop cashflow", letter: "L", Icon: Landmark, tint: "#6366f1" },
  { id: "library", label: "Library", sub: "Books & reading tracker", letter: "L", Icon: BookOpen, tint: "#8b5cf6" },
  { id: "money", label: "Money", sub: "Spending & budgets", letter: "M", Icon: Wallet, tint: "#d48a00" },
  { id: "settings", label: "Settings", sub: "Account, sync & integrations", letter: "S", Icon: Settings, tint: "#94a3b8" },
  { id: "today", label: "Today", sub: "Daily dial, tasks & habits", letter: "T", Icon: House, tint: "#0ea5e9" },
];

interface EdgeIndexNavProps {
  view: View;
  onSelect: (v: View) => void;
  open: boolean;
  setOpen: (v: boolean) => void;
  dark: boolean;
  onToggleTheme: () => void;
  onQuickAdd: () => void;
  onOpenNotes: () => void;
  onCloseDay: () => void;
  ready: number;
  user: { displayName?: string | null; email?: string | null; photoURL?: string | null } | null;
}

const RAIL_STEP_PX = 34;

export default function EdgeIndexNav({
  view,
  onSelect,
  open,
  setOpen,
  dark,
  onToggleTheme,
  onQuickAdd,
  onOpenNotes,
  onCloseDay,
  ready,
  user,
}: EdgeIndexNavProps) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [hoverPos, setHoverPos] = useState<number | null>(null);
  const lastLetterRef = useRef<string | null>(null);

  const groups = useMemo(() => {
    const map = new Map<string, TabItem[]>();
    for (const tab of ALL_TABS) {
      const arr = map.get(tab.letter) ?? [];
      arr.push(tab);
      map.set(tab.letter, arr);
    }
    return Array.from(map.entries()).map(([letter, items]) => ({ letter, items }));
  }, []);

  const activeLetterForView = ALL_TABS.find((t) => t.id === view)?.letter ?? "T";
  const hoveredIdx =
    hoverPos !== null ? Math.max(0, Math.min(groups.length - 1, Math.round(hoverPos))) : null;
  const hoveredGroup = hoveredIdx !== null ? groups[hoveredIdx] : null;

  const updateFromClientY = (clientY: number) => {
    const rect = railRef.current?.getBoundingClientRect();
    if (!rect || rect.height <= 0) return;
    const raw = ((clientY - rect.top) / rect.height) * groups.length - 0.5;
    const clamped = Math.max(0, Math.min(groups.length - 1, raw));
    setHoverPos(clamped);

    const nextLetter = groups[Math.round(clamped)]?.letter ?? null;
    if (nextLetter && nextLetter !== lastLetterRef.current) {
      lastLetterRef.current = nextLetter;
      try {
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          navigator.vibrate(8);
        }
      } catch {
        // ignore unsupported haptics
      }
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore pointer capture issues
    }
    lastLetterRef.current = null;
    setScrubbing(true);
    setOpen(true);
    updateFromClientY(e.clientY);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbing) return;
    e.preventDefault();
    updateFromClientY(e.clientY);
  };

  const handlePointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbing) return;
    e.preventDefault();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const idx =
      hoverPos !== null ? Math.max(0, Math.min(groups.length - 1, Math.round(hoverPos))) : null;
    const targetGroup = idx !== null ? groups[idx] : null;

    setScrubbing(false);

    if (targetGroup && targetGroup.items.length === 1) {
      // Single tab on this letter: navigate immediately like Niagara Launcher!
      onSelect(targetGroup.items[0].id);
      setOpen(false);
      setHoverPos(null);
    } else if (targetGroup && targetGroup.items.length > 1) {
      // Multiple tabs under this letter (e.g. L: Ledger Pro & Library): keep list open for quick tap
      setHoverPos(idx);
    } else {
      setHoverPos(null);
    }
  };

  const closeOverlay = () => {
    setOpen(false);
    setScrubbing(false);
    setHoverPos(null);
  };

  const pickTab = (id: View) => {
    onSelect(id);
    closeOverlay();
  };

  const railHeight = groups.length * RAIL_STEP_PX;

  return (
    <>
      {/* Full-screen blurred Niagara-style tab launcher overlay (mobile only) */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="edge-nav-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={closeOverlay}
            className="fixed inset-0 z-[65] flex flex-col md:hidden"
            style={{
              background: "rgba(9, 11, 16, 0.78)",
              backdropFilter: "blur(24px) saturate(140%)",
              WebkitBackdropFilter: "blur(24px) saturate(140%)",
            }}
          >
            {/* Header row inside overlay (hidden while thumb is actively scrubbing) */}
            {!scrubbing && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                onClick={(e) => e.stopPropagation()}
                className="flex shrink-0 items-center justify-between px-6 pt-[max(16px,env(safe-area-inset-top))] pr-14 pb-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {user?.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || "Profile"}
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 shrink-0 rounded-full border border-white/20 object-cover"
                    />
                  ) : (
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white"
                      style={{ background: "var(--dl-primary)" }}
                    >
                      {(user?.displayName || user?.email || "D").charAt(0).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold text-white">
                      {user?.displayName || "All tabs"}
                    </p>
                    <p className="text-[11px] text-white/55">
                      {ready}% done today · drag edge to scrub
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeOverlay}
                  aria-label="Close navigation"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/12 text-white/85 active:bg-white/20"
                >
                  <X className="h-4 w-4" />
                </button>
              </motion.div>
            )}

            {/* Main floating list area */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="dl-scroll flex min-h-0 flex-1 flex-col justify-center overflow-y-auto pt-2 pr-24 pb-[max(28px,env(safe-area-inset-bottom))] pl-7"
            >
              {scrubbing && hoveredGroup ? (
                /* Focused letter view while actively sliding along the wave rail */
                <motion.div
                  key={hoveredGroup.letter}
                  initial={{ opacity: 0.4, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.12 }}
                  className="space-y-4"
                >
                  <p className="text-[18px] font-bold tracking-wide text-white/85">
                    {hoveredGroup.letter}
                  </p>
                  <div className="space-y-3.5">
                    {hoveredGroup.items.map((tab) => {
                      const active = view === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => pickTab(tab.id)}
                          className="flex w-full items-center gap-4 text-left"
                        >
                          <span
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white shadow-lg"
                            style={{
                              background: active ? tab.tint : "rgba(255,255,255,0.14)",
                              border: `1px solid ${active ? tab.tint : "rgba(255,255,255,0.22)"}`,
                            }}
                          >
                            <tab.Icon className="h-5 w-5" strokeWidth={2.2} />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-[22px] font-bold tracking-tight text-white">
                              {tab.label}
                            </p>
                            <p className="truncate text-[12px] text-white/55">{tab.sub}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <p className="pt-2 text-[11.5px] font-medium text-white/45">
                    {hoveredGroup.items.length === 1
                      ? `Release to open ${hoveredGroup.items[0].label}`
                      : "Release, then tap a tab"}
                  </p>
                </motion.div>
              ) : (
                /* Full alphabetical tab list (exact Niagara list rhythm) */
                <div className="my-auto space-y-5">
                  <div className="space-y-4">
                    {groups.map((group) => {
                      const highlighted = hoveredGroup?.letter === group.letter;
                      return (
                        <div
                          key={group.letter}
                          className="transition-opacity duration-150"
                          style={{
                            opacity: hoveredGroup && !highlighted ? 0.36 : 1,
                          }}
                        >
                          <p
                            className="mb-2 text-[13px] font-bold tracking-wider"
                            style={{ color: highlighted ? "#fff" : "rgba(255,255,255,0.58)" }}
                          >
                            {group.letter}
                          </p>
                          <div className="space-y-2.5">
                            {group.items.map((tab) => {
                              const active = view === tab.id;
                              return (
                                <button
                                  key={tab.id}
                                  type="button"
                                  onClick={() => pickTab(tab.id)}
                                  className="group flex w-full items-center gap-3.5 py-0.5 text-left transition-transform active:scale-[0.98]"
                                >
                                  <span
                                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white transition-colors"
                                    style={{
                                      background: active ? tab.tint : "rgba(255,255,255,0.12)",
                                      border: `1px solid ${active ? tab.tint : "rgba(255,255,255,0.2)"}`,
                                    }}
                                  >
                                    <tab.Icon className="h-[18px] w-[18px]" strokeWidth={2.1} />
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <p
                                      className="truncate text-[19px] leading-tight font-semibold tracking-tight"
                                      style={{ color: active ? "#fff" : "rgba(255,255,255,0.92)" }}
                                    >
                                      {tab.label}
                                    </p>
                                    <p className="truncate text-[11.5px] text-white/48">{tab.sub}</p>
                                  </div>
                                  {active && (
                                    <span
                                      className="h-2 w-2 shrink-0 rounded-full"
                                      style={{ background: tab.tint }}
                                    />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Quick actions cluster at bottom of overlay */}
                  <div className="space-y-2 border-t border-white/12 pt-4">
                    <div className="flex flex-wrap gap-2">
                      {[
                        { label: "Quick add", Icon: Plus, onClick: () => { closeOverlay(); onQuickAdd(); } },
                        { label: "Notes", Icon: NotebookPen, onClick: () => { closeOverlay(); onOpenNotes(); } },
                        { label: dark ? "Light mode" : "Dark mode", Icon: SunMoon, onClick: () => onToggleTheme() },
                        { label: "Close day", Icon: MoonStar, onClick: () => { closeOverlay(); onCloseDay(); } },
                      ].map((action) => (
                        <button
                          key={action.label}
                          type="button"
                          onClick={action.onClick}
                          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[12px] font-medium text-white/90 active:bg-white/20"
                        >
                          <action.Icon className="h-3.5 w-3.5" />
                          {action.label}
                        </button>
                      ))}
                    </div>
                    <div className="rounded-2xl bg-white/8 text-white">
                      <PWAInstallButton variant="row" />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Right-edge Niagara wave alphabet scrubber (always accessible on mobile) */}
      <div
        ref={railRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        role="navigation"
        aria-label="Tab index scrubber"
        className="fixed right-1 top-1/2 z-[70] flex -translate-y-1/2 touch-none select-none flex-col items-center justify-center md:hidden"
        style={{
          height: `${railHeight}px`,
          width: "30px",
        }}
      >
        {/* Subtle pill backing when resting so letters remain legible over any background */}
        <div
          className="pointer-events-none absolute inset-y-[-6px] right-0 w-[26px] rounded-full transition-opacity duration-200"
          style={{
            background: open
              ? "transparent"
              : dark
                ? "rgba(18, 22, 34, 0.56)"
                : "rgba(255, 255, 255, 0.72)",
            backdropFilter: open ? undefined : "blur(14px)",
            WebkitBackdropFilter: open ? undefined : "blur(14px)",
            border: open
              ? "none"
              : dark
                ? "1px solid rgba(255,255,255,0.12)"
                : "1px solid rgba(15,23,42,0.08)",
            boxShadow: open ? "none" : "0 4px 16px rgba(10,16,38,0.12)",
          }}
        />

        {/* Floating circular magnified letter bubble (exact video signature) */}
        <AnimatePresence>
          {scrubbing && hoveredGroup && hoverPos !== null && (
            <motion.div
              key="bubble"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{
                opacity: 1,
                scale: 1,
                y: (hoverPos + 0.5) * RAIL_STEP_PX - railHeight / 2,
              }}
              exit={{ opacity: 0, scale: 0.6 }}
              transition={{ type: "spring", stiffness: 520, damping: 32 }}
              className="pointer-events-none absolute right-[88px] flex h-[54px] w-[54px] items-center justify-center rounded-full border border-white/25 text-[24px] font-bold text-white shadow-2xl"
              style={{
                background: "rgba(28, 32, 42, 0.88)",
                backdropFilter: "blur(16px)",
                WebkitBackdropFilter: "blur(16px)",
              }}
            >
              {hoveredGroup.letter}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Individual letter nodes curving outward in a smooth wave */}
        {groups.map((group, i) => {
          const isCurrent = activeLetterForView === group.letter;
          const isHovered = hoveredIdx === i;

          let tx = 0;
          let scale = 1;
          if (scrubbing && hoverPos !== null) {
            const dist = Math.abs(i - hoverPos);
            const radius = 2.4;
            if (dist < radius) {
              const bell = Math.cos((dist / radius) * (Math.PI / 2));
              const wave = bell * bell;
              tx = -wave * 54;
              scale = 1 + wave * 0.45;
            }
          }

          return (
            <span
              key={group.letter}
              className="pointer-events-none relative flex items-center justify-center text-[11px] font-bold leading-none transition-colors duration-100"
              style={{
                height: `${RAIL_STEP_PX}px`,
                width: "26px",
                transform: `translate3d(${tx.toFixed(1)}px, 0, 0) scale(${scale.toFixed(2)})`,
                transition: scrubbing
                  ? "transform 45ms linear, color 100ms ease"
                  : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1), color 150ms ease",
                color: open
                  ? isHovered
                    ? "#ffffff"
                    : "rgba(255,255,255,0.68)"
                  : isCurrent
                    ? "var(--dl-primary)"
                    : dark
                      ? "rgba(255,255,255,0.72)"
                      : "rgba(15,23,42,0.68)",
              }}
            >
              {group.letter}
              {!open && isCurrent && (
                <span
                  className="absolute right-[1px] h-1 w-1 rounded-full"
                  style={{ background: "var(--dl-primary)" }}
                />
              )}
            </span>
          );
        })}
      </div>
    </>
  );
}
