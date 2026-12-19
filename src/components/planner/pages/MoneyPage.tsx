"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  Check,
  Pencil,
  PieChart,
  PiggyBank,
  Plus,
  Receipt,
  Repeat,
  Trash2,
  TrendingDown,
  Wallet,
  X,
} from "lucide-react";
import { Eyebrow, Panel, PanelHead, Select } from "../ui";
import { CountUp, RiseText, burst } from "../motion";
import { fmt, uid, type Tone } from "../store";
import {
  CATS,
  CURRENCY,
  daysUntil,
  isPaid,
  money,
  moneyStore,
  moneySummary,
  monthByCat,
  monthKey,
  nextDue,
  spentToday,
  type Cat,
} from "../data/money";

const JAR_HEX: Record<string, string> = {
  sky: "#1d8fe1",
  violet: "#8a6bff",
  green: "#0fbf83",
  coral: "#e5486a",
  sun: "#f5a700",
  blue: "#3451e8",
  pink: "#e0559b",
  ink: "#6372a3",
};

const BILL_TONE_HEX: Record<string, string> = {
  ink: "#56638f",
  sky: "#1d8fe1",
  green: "#0e9f6e",
  sun: "#f5a700",
  coral: "#e5486a",
  violet: "#7c5cff",
  blue: "#3451e8",
  pink: "#e0559b",
};

const JAR_EMOJIS = ["🌴", "💻", "☂️", "🏠", "🚗", "✈️"];
const JAR_TONES: Tone[] = ["sky", "violet", "green", "coral", "sun"];

function addDays(d: Date, n: number) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  return x;
}

function targetMonthLabel(saved: number, goal: number, monthly: number, now: Date) {
  if (saved >= goal) return "Goal reached";
  const left = goal - saved;
  const mo = Math.max(1, Math.ceil(left / Math.max(1, monthly)));
  const dt = new Date(now.getFullYear(), now.getMonth() + mo, 1);
  return `${mo} mo to go · ${dt.toLocaleDateString("en-GB", { month: "short", year: "numeric" })}`;
}

/** Interactive donut chart with hover expand & center readout. */
function MonthDonut({
  byCat,
  total,
  budget,
  hover,
  onHover,
}: {
  byCat: Record<Cat, number>;
  total: number;
  budget: number;
  hover: Cat | null;
  onHover: (c: Cat | null) => void;
}) {
  const r = 70;
  const c = 2 * Math.PI * r;
  const list = (Object.keys(CATS) as Cat[])
    .map((k) => ({ k, v: byCat[k], label: CATS[k].label, color: CATS[k].color }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v);

  let offset = 0;
  const slices = list.map((x) => {
    const share = total > 0 ? x.v / total : 0;
    const len = share * c;
    const s = { ...x, share, len, start: offset };
    offset += len;
    return s;
  });

  const active = hover ? slices.find((s) => s.k === hover) : null;

  return (
    <div className="relative flex h-[190px] w-[190px] shrink-0 items-center justify-center">
      <svg viewBox="0 0 190 190" className="h-full w-full -rotate-90 overflow-visible">
        <circle cx="95" cy="95" r={r} fill="none" stroke="var(--dl-track)" strokeWidth="22" />
        {slices.map((s) => {
          const isOn = hover === s.k;
          const dim = hover != null && !isOn;
          return (
            <circle
              key={s.k}
              cx="95"
              cy="95"
              r={isOn ? r + 2 : r}
              fill="none"
              stroke={s.color}
              strokeWidth={isOn ? 27 : 22}
              strokeDasharray={`${Math.max(0, s.len - (slices.length > 1 ? 1.5 : 0))} ${c}`}
              strokeDashoffset={-s.start}
              opacity={dim ? 0.32 : 1}
              className="cursor-pointer transition-all duration-200 ease-out"
              onMouseEnter={() => onHover(s.k)}
              onMouseLeave={() => onHover(null)}
            />
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
        <span className="text-[11px] font-medium text-[var(--dl-ink-3)]">
          {active ? active.label : "This month"}
        </span>
        <span className="dl-display mt-0.5 text-[27px] leading-none text-[var(--dl-ink)] tabular-nums">
          {money(Math.round(active ? active.v : total))}
        </span>
        <span className="mt-1 text-[10.5px] text-[var(--dl-ink-3)] tabular-nums">
          {active ? `${Math.round(active.share * 100)}% of total` : `${money(budget)} budget`}
        </span>
      </div>
    </div>
  );
}

/** Smooth cubic-bezier spline path helper (Catmull-Rom to Bezier). */
function smoothPath(pts: { x: number; y: number }[]) {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M${pts[0].x},${pts[0].y}`;
  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}

/** Six-month spending spline chart matching the screenshot. */
function SixMonthsChart({
  months,
  budget,
}: {
  months: { m: string; spent: number }[];
  budget: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const W = 780;
  const H = 220;
  const PL = 52;
  const PR = 26;
  const PT = 24;
  const PB = 34;
  const cw = W - PL - PR;
  const ch = H - PT - PB;

  const rawMax = Math.max(budget * 1.15, ...months.map((x) => x.spent), 500);
  const maxY = Math.ceil(rawMax / 500) * 500;
  const yOf = (v: number) => PT + ch - (Math.max(0, v) / maxY) * ch;
  const xOf = (i: number) => PL + (months.length > 1 ? (i / (months.length - 1)) * cw : cw / 2);

  const pts = months.map((m, i) => ({ x: xOf(i), y: yOf(m.spent), ...m }));
  const line = smoothPath(pts);
  const area = pts.length ? `${line} L${pts[pts.length - 1].x.toFixed(1)},${PT + ch} L${pts[0].x.toFixed(1)},${PT + ch} Z` : "";
  const budgetY = yOf(budget);

  const ticks = 5;
  const gridVals = Array.from({ length: ticks + 1 }, (_, i) => Math.round((maxY / ticks) * i));

  return (
    <div className="relative w-full overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[220px] w-full min-w-[540px] select-none">
        <defs>
          <linearGradient id="dl-six-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8a6bff" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#3451e8" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="dl-six-line" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#5f78ff" />
            <stop offset="55%" stopColor="#7c5cff" />
            <stop offset="100%" stopColor="#d96bff" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines */}
        {gridVals.map((v) => {
          const y = yOf(v);
          const lbl = v === 0 ? `${CURRENCY}0` : v >= 1000 ? `${CURRENCY}${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : `${CURRENCY}${v}`;
          return (
            <g key={v}>
              <line x1={PL} y1={y} x2={W - PR} y2={y} stroke="var(--dl-line)" strokeWidth="1" opacity="0.7" />
              <text x={PL - 10} y={y + 4} textAnchor="end" fontSize="11" fill="var(--dl-ink-3)" className="tabular-nums">
                {lbl}
              </text>
            </g>
          );
        })}

        {/* Dashed budget line */}
        {budget > 0 && (
          <g>
            <line x1={PL} y1={budgetY} x2={W - PR} y2={budgetY} stroke="#ff6c86" strokeWidth="1.5" strokeDasharray="5 5" opacity="0.85" />
            <text x={W - PR} y={budgetY - 7} textAnchor="end" fontSize="11" fontWeight="600" fill="#ff7390">
              Budget {money(budget)}
            </text>
          </g>
        )}

        {/* Area & spline */}
        {area && <path d={area} fill="url(#dl-six-area)" />}
        {line && <path d={line} fill="none" stroke="url(#dl-six-line)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}

        {/* Interactive nodes */}
        {pts.map((p, i) => {
          const over = p.spent > budget && budget > 0;
          const isHover = hoverIdx === i;
          const fill = over ? "#ff5c77" : "#7c5cff";
          return (
            <g
              key={p.m}
              className="cursor-pointer"
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
            >
              <circle cx={p.x} cy={p.y} r="18" fill="transparent" />
              {isHover && (
                <circle cx={p.x} cy={p.y} r="11" fill={fill} opacity="0.22" className="transition-all duration-150" />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={isHover ? 6.5 : 5}
                fill={fill}
                stroke="var(--dl-surface)"
                strokeWidth="2.5"
                className="transition-all duration-150"
              />
              {isHover && (
                <g transform={`translate(${Math.max(PL + 52, Math.min(W - PR - 52, p.x))}, ${Math.max(28, p.y - 16)})`}>
                  <rect x="-50" y="-26" width="100" height="24" rx="8" fill="var(--dl-solid)" />
                  <text x="0" y="-10" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#fff" className="tabular-nums">
                    {p.m}: {money(p.spent)}
                  </text>
                </g>
              )}
              <text
                x={p.x}
                y={H - 10}
                textAnchor="middle"
                fontSize="11.5"
                fontWeight={isHover || i === pts.length - 1 ? "700" : "500"}
                fill={isHover ? "var(--dl-ink)" : "var(--dl-ink-3)"}
              >
                {p.m}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Standalone glass mason jar card matching the Dayline Money screenshot. */
function JarCard({
  jar,
  now,
  coin,
  onDeposit,
  onDelete,
}: {
  jar: { id: string; name: string; goal: number; saved: number; monthly: number; tone: Tone; emoji: string };
  now: Date;
  coin: boolean;
  onDeposit: (amt: number, e: React.MouseEvent) => void;
  onDelete: () => void;
}) {
  const pct = Math.min(1, jar.saved / Math.max(1, jar.goal));
  const color = JAR_HEX[jar.tone] ?? "#1d8fe1";
  const yWater = 138 - pct * 94;
  const stageBg =
    jar.tone === "green"
      ? "linear-gradient(180deg, rgba(14,45,42,0.92) 0%, rgba(16,28,36,0.98) 100%)"
      : jar.tone === "violet"
        ? "linear-gradient(180deg, rgba(36,24,68,0.92) 0%, rgba(18,20,42,0.98) 100%)"
        : "linear-gradient(180deg, rgba(16,36,58,0.92) 0%, rgba(14,22,40,0.98) 100%)";

  const quickAmts = [25, 100, jar.monthly || 350];

  return (
    <Panel className="group transition-transform duration-300 hover:-translate-y-1">
      <div className="mb-3 flex items-start gap-2.5">
        <span
          className="dl-wiggle flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px]"
          style={{ background: `${color}22`, color }}
        >
          <PiggyBank className="h-[18px] w-[18px]" strokeWidth={2.1} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="dl-display truncate text-[22px] leading-[1.1]">{jar.name}</h3>
          <p className="mt-0.5 truncate text-[12px] text-[var(--dl-ink-3)]">
            {targetMonthLabel(jar.saved, jar.goal, jar.monthly, now)}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <span className="text-[13px] font-bold tabular-nums" style={{ color }}>
            {Math.round(pct * 100)}%
          </span>
          <button
            onClick={onDelete}
            aria-label={`Remove ${jar.name}`}
            className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--dl-ink-3)] opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[var(--dl-coral-soft)] hover:text-[var(--dl-coral)]"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Deep gradient jar stage */}
      <div
        className="relative mb-4 flex h-[178px] items-center justify-center overflow-hidden rounded-[20px] border transition-all duration-300"
        style={{ background: stageBg, borderColor: "rgba(255,255,255,0.06)" }}
      >
        {coin && (
          <span className="dl-coin pointer-events-none absolute top-0 left-1/2 z-20 -ml-3.5 flex h-7 w-7 items-center justify-center rounded-full bg-[#ffc53d] text-[13px] font-bold text-[#0e1530] shadow-lg">
            {CURRENCY}
          </span>
        )}
        <svg
          viewBox="0 0 130 156"
          className="h-[154px] w-[128px] transition-transform duration-300 ease-out group-hover:scale-[1.05] group-hover:-translate-y-1"
        >
          <defs>
            <clipPath id={`dl-jar-${jar.id}`}>
              <rect x="22" y="34" width="86" height="108" rx="22" />
            </clipPath>
          </defs>
          {/* Metallic jar lid */}
          <rect x="38" y="10" width="54" height="13" rx="5" fill="#4b5575" />
          <rect x="38" y="10" width="54" height="5" rx="2.5" fill="#6a7599" opacity="0.6" />
          <rect x="44" y="23" width="42" height="11" rx="3" fill="rgba(255,255,255,0.16)" stroke="rgba(255,255,255,0.35)" strokeWidth="1.5" />

          {/* Liquid + coins clipped to glass */}
          <g clipPath={`url(#dl-jar-${jar.id})`}>
            <rect x="22" y="34" width="86" height="108" fill="rgba(255,255,255,0.06)" />
            {pct > 0 && (
              <>
                <rect x="10" y={yWater + 6} width="110" height="138" fill={color} opacity="0.9" />
                <path
                  className="dl-wave"
                  d={`M-90 ${yWater} Q-67 ${yWater - 7} -45 ${yWater} T0 ${yWater} T45 ${yWater} T90 ${yWater} T135 ${yWater} T180 ${yWater} L180 150 L-90 150 Z`}
                  fill={color}
                  opacity="0.72"
                />
              </>
            )}
            {/* Gold coins settled at bottom */}
            {Array.from({ length: Math.max(2, Math.min(8, Math.round(pct * 8))) }, (_, i) => {
              const cx = 34 + (i % 4) * 18 + (i >= 4 ? 8 : 0);
              const cy = i >= 4 ? 129 : 135;
              return (
                <g key={i}>
                  <ellipse cx={cx} cy={cy} rx="11" ry="4" fill="#d48a00" />
                  <ellipse cx={cx} cy={cy - 1.5} rx="11" ry="3.5" fill="#ffc53d" />
                </g>
              );
            })}
          </g>

          {/* Glass outline & shine */}
          <rect x="22" y="34" width="86" height="108" rx="22" fill="none" stroke="rgba(255,255,255,0.38)" strokeWidth="3.2" />
          <path d="M33 48 V116" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" opacity="0.32" />

          {/* Tilted paper sticker label */}
          <g transform="translate(65, 86) rotate(-5)">
            <rect x="-32" y="-19" width="64" height="38" rx="6" fill="#f7f9fc" opacity="0.95" />
            <text x="0" y="-2" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#0e1530" className="tabular-nums">
              {money(jar.saved)}
            </text>
            <text x="0" y="11" textAnchor="middle" fontSize="8.5" fill="#5b6484" className="tabular-nums">
              of {money(jar.goal)}
            </text>
          </g>
        </svg>
      </div>

      {/* Progress & footer */}
      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[12.5px] tabular-nums">
        <span>
          <strong className="font-semibold text-[var(--dl-ink)]">{money(jar.saved)}</strong>{" "}
          <span className="text-[var(--dl-ink-3)]">of {money(jar.goal)}</span>
        </span>
        <span className="text-[var(--dl-ink-3)]">{money(jar.monthly)} / month</span>
      </div>
      <div className="mb-3.5 h-1.5 overflow-hidden rounded-full bg-[var(--dl-track)]">
        <motion.div
          className="h-full rounded-full"
          style={{ background: color }}
          initial={{ width: 0 }}
          animate={{ width: `${pct * 100}%` }}
          transition={{ duration: 0.7 }}
        />
      </div>

      <div className="mt-auto grid grid-cols-3 gap-1.5">
        {quickAmts.map((amt, idx) => (
          <button
            key={`${amt}-${idx}`}
            onClick={(e) => onDeposit(amt, e)}
            className={`dl-btn dl-btn-sm tabular-nums ${idx === 2 ? "text-[#0b0f1e] font-semibold" : "dl-btn-ghost"}`}
            style={idx === 2 ? { background: color, borderColor: "transparent" } : undefined}
          >
            +{CURRENCY}
            {amt}
          </button>
        ))}
      </div>
    </Panel>
  );
}

export default function MoneyPage({ now }: { now: Date }) {
  const m = moneyStore.use() ?? moneyStore.get();
  const [hoverCat, setHoverCat] = useState<Cat | null>(null);
  const [hoverBillId, setHoverBillId] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [cat, setCat] = useState<Cat>("food");
  const [coinJar, setCoinJar] = useState<string | null>(null);
  const [showAddBill, setShowAddBill] = useState(false);
  const [showAddJar, setShowAddJar] = useState(false);

  // Add bill form
  const [bName, setBName] = useState("");
  const [bAmt, setBAmt] = useState("");
  const [bDay, setBDay] = useState("15");
  const [bKind, setBKind] = useState<"bill" | "sub">("bill");

  // Add jar form
  const [jName, setJName] = useState("");
  const [jGoal, setJGoal] = useState("");
  const [jEmoji, setJEmoji] = useState("🌴");
  const [jTone, setJTone] = useState<Tone>("sky");

  // Edit budget modal
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [draftDaily, setDraftDaily] = useState("");
  const [draftMonthly, setDraftMonthly] = useState("");
  const [budgetFocus, setBudgetFocus] = useState<"daily" | "monthly">("daily");

  const openBudgetEditor = (focus: "daily" | "monthly") => {
    setBudgetFocus(focus);
    setDraftDaily(String(m.dailyBudget));
    setDraftMonthly(String(m.monthBudget));
    setBudgetModalOpen(true);
  };

  const bumpDraft = (field: "daily" | "monthly", delta: number) => {
    if (field === "daily") {
      setDraftDaily((prev) => String(Math.max(0, Math.round((Number(prev) || 0) + delta))));
    } else {
      setDraftMonthly((prev) => String(Math.max(0, Math.round((Number(prev) || 0) + delta))));
    }
  };

  const saveBudgets = (e: React.FormEvent) => {
    e.preventDefault();
    const nextDaily = Math.max(0, Number(draftDaily) || 0);
    const nextMonthly = Math.max(0, Number(draftMonthly) || 0);
    if (!nextDaily && !nextMonthly) return;
    moneyStore.update((s) => ({
      ...s,
      dailyBudget: nextDaily > 0 ? nextDaily : s.dailyBudget,
      monthBudget: nextMonthly > 0 ? nextMonthly : s.monthBudget,
    }));
    setBudgetModalOpen(false);
  };

  const summary = moneySummary(m, now);
  const todaySpent = spentToday(m);
  const leftToday = m.dailyBudget - todaySpent;
  const usedPct = m.dailyBudget > 0 ? Math.min(100, Math.round((todaySpent / m.dailyBudget) * 100)) : 0;

  const byCat = useMemo(() => monthByCat(m), [m]);
  const monthTotal = Object.values(byCat).reduce((a, b) => a + b, 0);
  const monthLeft = Math.max(0, m.monthBudget - monthTotal);
  const monthName = now.toLocaleDateString("en-GB", { month: "long" });
  const dayOfMonth = Math.max(1, now.getDate());
  const avgPerDay = Math.round(monthTotal / dayOfMonth);

  const catList = (Object.keys(CATS) as Cat[]).sort((a, b) => byCat[b] - byCat[a]);
  const topCat = catList[0];
  const topShare = monthTotal > 0 ? Math.round((byCat[topCat] / monthTotal) * 100) : 0;

  const totalBills = m.bills.reduce((n, b) => n + b.amount, 0);
  const totalSubs = m.bills.filter((b) => b.kind === "sub").reduce((n, b) => n + b.amount, 0);
  const unpaidSoon = m.bills.filter((b) => !isPaid(b, now) && daysUntil(b.day, now) <= 5);
  const dueSoonMin = unpaidSoon.length ? Math.min(...unpaidSoon.map((b) => daysUntil(b.day, now))) : null;

  // 21-day rolling bill calendar strip starting today
  const stripDays = useMemo(() => Array.from({ length: 21 }, (_, i) => addDays(now, i)), [now]);
  const billsByDate = useMemo(() => {
    const map = new Map<string, typeof m.bills>();
    m.bills.forEach((b) => {
      if (isPaid(b, now)) return;
      const due = nextDue(b.day, now);
      const key = `${due.getFullYear()}-${due.getMonth()}-${due.getDate()}`;
      const arr = map.get(key) ?? [];
      arr.push(b);
      map.set(key, arr);
    });
    return map;
  }, [m.bills, now]);

  const sortedBills = [...m.bills].sort(
    (a, b) => Number(isPaid(a, now)) - Number(isPaid(b, now)) || daysUntil(a.day, now) - daysUntil(b.day, now),
  );

  const sixAvg = m.months.length ? Math.round(m.months.reduce((n, x) => n + x.spent, 0) / m.months.length) : 0;
  const latestMonth = m.months[m.months.length - 1];
  const underPct =
    latestMonth && m.monthBudget > 0
      ? Math.round(((m.monthBudget - latestMonth.spent) / m.monthBudget) * 100)
      : 0;

  const addSpend = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(amount);
    if (!label.trim() || !n || n <= 0) return;
    moneyStore.update((s) => ({
      ...s,
      spends: [
        ...s.spends,
        { id: uid(), label: label.trim(), amount: n, cat, at: fmt(now.getHours() * 60 + now.getMinutes()) },
      ],
    }));
    setLabel("");
    setAmount("");
  };

  const toggleBill = (id: string, day: number, e: React.MouseEvent) => {
    const bill = m.bills.find((b) => b.id === id);
    const paid = bill ? isPaid(bill, now) : false;
    if (!paid) burst(e.clientX, e.clientY, { count: 14, word: "Paid!" });
    const mk = monthKey(nextDue(day, now));
    moneyStore.update((s) => ({
      ...s,
      bills: s.bills.map((b) => (b.id === id ? { ...b, paidMonth: paid ? null : mk } : b)),
    }));
  };

  const addBill = (e: React.FormEvent) => {
    e.preventDefault();
    const a = Number(bAmt);
    const d = Math.max(1, Math.min(28, Number(bDay) || 1));
    if (!bName.trim() || !a) return;
    moneyStore.update((s) => ({
      ...s,
      bills: [
        ...s.bills,
        { id: uid(), name: bName.trim(), amount: a, day: d, kind: bKind, tone: bKind === "sub" ? "violet" : "sun", paidMonth: null },
      ],
    }));
    setBName("");
    setBAmt("");
    setShowAddBill(false);
  };

  const depositJar = (jarId: string, amt: number, e: React.MouseEvent) => {
    setCoinJar(jarId);
    setTimeout(() => setCoinJar((cur) => (cur === jarId ? null : cur)), 900);
    burst(e.clientX, e.clientY, { count: 10, word: `+${CURRENCY}${amt}` });
    moneyStore.update((s) => ({
      ...s,
      jars: s.jars.map((j) => (j.id === jarId ? { ...j, saved: Math.max(0, j.saved + amt) } : j)),
    }));
  };

  const addJar = (e: React.FormEvent) => {
    e.preventDefault();
    const g = Number(jGoal);
    if (!jName.trim() || !g) return;
    moneyStore.update((s) => ({
      ...s,
      jars: [
        ...s.jars,
        { id: uid(), name: jName.trim(), goal: g, saved: 0, monthly: Math.round(g / 12), tone: jTone, emoji: jEmoji },
      ],
    }));
    setJName("");
    setJGoal("");
    setShowAddJar(false);
  };

  return (
    <div className="space-y-5 pb-6">
      {/* Minimal editorial header matching screenshot */}
      <div className="flex flex-col gap-4 px-1 pt-2 pb-1 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="dl-eyebrow">Money</p>
          <h1 className="mt-1 text-[40px] leading-[1.02] text-[var(--dl-ink)] sm:text-[52px]">
            <RiseText text="Every coin, calmly counted." />
          </h1>
          <p className="mt-2 max-w-[500px] text-[13.5px] leading-snug text-[var(--dl-ink-2)]">
            This month at a glance, today&apos;s spend inside its budget, bills before they surprise you, then a jar for each dream.
          </p>
        </div>

        <div
          className="flex shrink-0 items-center gap-3 self-start rounded-[20px] border px-4 py-3 transition-transform duration-200 hover:-translate-y-0.5 md:self-end"
          style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)", boxShadow: "var(--dl-shadow)" }}
        >
          <span
            className="flex h-10 w-10 items-center justify-center rounded-[12px]"
            style={{ background: "var(--dl-soft-green)", color: "var(--dl-tone-green)" }}
          >
            <Wallet className="h-[18px] w-[18px]" />
          </span>
          <div>
            <p className="text-[13.5px] font-semibold text-[var(--dl-ink)] tabular-nums">
              {summary.savedPct}% of all goals saved
            </p>
            <p className="text-[12px] text-[var(--dl-ink-3)]">
              {summary.nextBill ? `Next bill: ${summary.nextBill.name}, ${summary.nextBill.days === 0 ? "today" : `in ${summary.nextBill.days}d`}` : "No bills due"}
            </p>
          </div>
        </div>
      </div>

      {/* Row 1: Where Month went + Today's spend */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-2">
        <Panel>
          <PanelHead
            icon={PieChart}
            tone="violet"
            title={`Where ${monthName} went`}
            sub={`${money(Math.round(monthTotal))} of ${money(m.monthBudget)} budget · hover a slice`}
            right={
              <button
                type="button"
                onClick={() => openBudgetEditor("monthly")}
                className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap"
                aria-label="Edit monthly budget"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit budget
              </button>
            }
          />

          <div className="flex flex-1 flex-col items-center gap-6 sm:flex-row">
            <MonthDonut byCat={byCat} total={monthTotal} budget={m.monthBudget} hover={hoverCat} onHover={setHoverCat} />
            <div className="w-full flex-1 space-y-2">
              {catList.map((k) => {
                const on = hoverCat === k;
                return (
                  <div
                    key={k}
                    onMouseEnter={() => setHoverCat(k)}
                    onMouseLeave={() => setHoverCat(null)}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 transition-all duration-150"
                    style={{ background: on ? "var(--dl-surface-2)" : "transparent", transform: on ? "translateX(3px)" : undefined }}
                  >
                    <span className="inline-flex items-center gap-2 text-[13px] font-medium">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: CATS[k].color }} />
                      {CATS[k].label}
                    </span>
                    <span className="text-[13px] font-semibold tabular-nums">{money(Math.round(byCat[k]))}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3 mini stat boxes matching screenshot */}
          <div className="mt-5 grid grid-cols-3 gap-2.5">
            {[
              { label: "Biggest", color: CATS[topCat].color, val: `${topShare}%`, sub: monthTotal > 0 ? CATS[topCat].label : "—" },
              { label: "Left", color: "#0e9f6e", val: money(Math.round(monthLeft)), sub: "this month" },
              { label: "Per day", color: "#7c5cff", val: money(avgPerDay), sub: "on average" },
            ].map((s) => (
              <div
                key={s.label}
                className="rounded-[16px] p-3 transition-transform duration-200 hover:-translate-y-0.5"
                style={{ background: "var(--dl-surface-2)" }}
              >
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--dl-ink-3)]">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color }} />
                  {s.label}
                </p>
                <p className="dl-display mt-1 text-[23px] leading-none tabular-nums">{s.val}</p>
                <p className="mt-1 text-[11px] text-[var(--dl-ink-3)]">{s.sub}</p>
              </div>
            ))}
          </div>
        </Panel>

        <Panel>
          <PanelHead
            icon={Receipt}
            tone="coral"
            title="Today's spend"
            sub={`${money(todaySpent, 2)} spent of ${money(m.dailyBudget)} a day`}
            right={
              <button
                type="button"
                onClick={() => openBudgetEditor("daily")}
                className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap"
                aria-label="Edit daily budget"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit budget
              </button>
            }
          />

          {/* Mint-tinted hero budget box */}
          <div
            className="mb-4 rounded-[18px] border p-4"
            style={{
              background: leftToday < 0 ? "var(--dl-soft-coral)" : "var(--dl-soft-green)",
              borderColor: leftToday < 0 ? "color-mix(in srgb, var(--dl-coral) 28%, transparent)" : "color-mix(in srgb, var(--dl-mint) 28%, transparent)",
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11.5px] font-semibold" style={{ color: leftToday < 0 ? "var(--dl-tone-coral)" : "var(--dl-tone-green)" }}>
                  {leftToday < 0 ? "Over budget today" : "Left to spend today"}
                </p>
                <p className="dl-display mt-1 text-[38px] leading-none tabular-nums" style={{ color: leftToday < 0 ? "var(--dl-tone-coral)" : "var(--dl-tone-green)" }}>
                  {leftToday < 0 ? `−${CURRENCY}` : CURRENCY}
                  <CountUp value={Math.round(Math.abs(leftToday))} />
                </p>
              </div>
              <div className="text-right tabular-nums">
                <p className="text-[13px] font-bold">{usedPct}%</p>
                <p className="text-[11px] text-[var(--dl-ink-3)]">used</p>
              </div>
            </div>
            {/* Segmented multi-category bar */}
            <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-black/15">
              {m.spends.map((sp) => (
                <span
                  key={sp.id}
                  style={{
                    width: `${Math.min(100, (sp.amount / Math.max(1, m.dailyBudget)) * 100)}%`,
                    background: CATS[sp.cat].color,
                  }}
                  title={`${sp.label}: ${money(sp.amount, 2)}`}
                />
              ))}
            </div>
          </div>

          {/* Add spend inline bar */}
          <form onSubmit={addSpend} className="space-y-2.5">
            <div className="flex gap-2">
              <input
                type="number"
                step="0.01"
                min="0"
                className="dl-input h-10 w-[104px] shrink-0 tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                placeholder={`${CURRENCY}0.00`}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              <input
                className="dl-input h-10 min-w-0 flex-1"
                placeholder="What was it?"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
              <button className="dl-btn dl-btn-primary h-10 shrink-0 px-4" disabled={!label.trim() || !Number(amount)}>
                Log
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(CATS) as Cat[]).map((k) => {
                const on = cat === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setCat(k)}
                    className="inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-semibold transition-all duration-150 hover:-translate-y-0.5"
                    style={{
                      borderColor: on ? CATS[k].color : "var(--dl-line)",
                      background: on ? `${CATS[k].color}26` : "var(--dl-surface-2)",
                      color: on ? CATS[k].color : "var(--dl-ink-2)",
                    }}
                  >
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: CATS[k].color }} />
                    {CATS[k].label}
                  </button>
                );
              })}
            </div>
          </form>

          {/* Receipts */}
          <Eyebrow className="mt-5" right={<span className="text-[11px] text-[var(--dl-ink-3)]">{m.spends.length} today</span>}>
            Receipts
          </Eyebrow>
          <div className="divide-y divide-[var(--dl-line)]">
            {m.spends.length === 0 && (
              <p className="py-5 text-center text-[13px] text-[var(--dl-ink-3)]">No receipts logged today.</p>
            )}
            {m.spends.map((s) => (
              <div key={s.id} className="dl-row group flex items-center gap-3 rounded-xl px-1 py-2.5">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-[12px] font-bold"
                  style={{ background: `${CATS[s.cat].color}22`, color: CATS[s.cat].color }}
                >
                  {s.label[0]?.toUpperCase() ?? "R"}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-semibold">{s.label}</p>
                  <p className="text-[11.5px] text-[var(--dl-ink-3)]">
                    {s.at} · {CATS[s.cat].label}
                  </p>
                </div>
                <span className="text-[13.5px] font-semibold text-[var(--dl-ink)] tabular-nums">−{money(s.amount, 2)}</span>
                <button
                  aria-label="Delete spend"
                  onClick={() => moneyStore.update((st) => ({ ...st, spends: st.spends.filter((x) => x.id !== s.id) }))}
                  className="opacity-0 transition-opacity group-hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5 text-[var(--dl-ink-3)] hover:text-[var(--dl-coral)]" />
                </button>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {/* Row 2: Bills & subscriptions with 21-day rolling calendar strip */}
      <Panel>
        <PanelHead
          icon={Bell}
          tone="sun"
          title="Bills & subscriptions"
          sub={`${money(totalBills)} a month · subscriptions ${money(totalSubs)}`}
          right={
            <div className="flex items-center gap-2">
              {dueSoonMin != null && (
                <span className="inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[11.5px] font-semibold" style={{ background: "var(--dl-soft-coral)", color: "var(--dl-tone-coral)" }}>
                  {unpaidSoon.length} due in {dueSoonMin === 0 ? "today" : `${dueSoonMin} ${dueSoonMin === 1 ? "day" : "days"}`}
                </span>
              )}
              <button className="dl-btn dl-btn-sm dl-btn-ghost" onClick={() => setShowAddBill((v) => !v)}>
                <Plus className="h-3.5 w-3.5" /> Add bill
              </button>
            </div>
          }
        />

        {/* Rolling 21-day date strip */}
        <div className="dl-hscroll mb-5 flex items-end gap-1.5 overflow-x-auto pb-2 pt-8">
          {stripDays.map((d, i) => {
            const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
            const dayBills = billsByDate.get(key) ?? [];
            const isToday = i === 0;
            const showMonth = i > 0 && d.getDate() === 1;
            const wd = d.toLocaleDateString("en-GB", { weekday: "short" }).slice(0, 2);
            const mon = d.toLocaleDateString("en-GB", { month: "short" }).toUpperCase();
            return (
              <div key={key} className="relative flex w-[46px] shrink-0 flex-col items-center">
                {dayBills.length > 0 && (
                  <div className="absolute -top-7 flex -space-x-1">
                    {dayBills.slice(0, 2).map((b) => {
                      const hex = BILL_TONE_HEX[b.tone] ?? "#3451e8";
                      return (
                        <button
                          key={b.id}
                          onMouseEnter={() => setHoverBillId(b.id)}
                          onMouseLeave={() => setHoverBillId(null)}
                          title={`${b.name} · ${money(b.amount)}`}
                          className="flex h-6 w-6 items-center justify-center rounded-full text-[10.5px] font-bold text-white shadow transition-transform duration-150 hover:scale-125 hover:-translate-y-1"
                          style={{ background: hex }}
                        >
                          {b.name[0]?.toUpperCase()}
                        </button>
                      );
                    })}
                  </div>
                )}
                <div
                  className="flex h-[54px] w-full flex-col items-center justify-center rounded-[14px] transition-colors"
                  style={{
                    background: isToday ? "var(--dl-primary)" : dayBills.length ? "var(--dl-surface-2)" : "transparent",
                    color: isToday ? "#fff" : "var(--dl-ink)",
                    border: dayBills.length && !isToday ? "1px solid var(--dl-line-2)" : "1px solid transparent",
                  }}
                >
                  <span className={`text-[10px] font-semibold ${isToday ? "text-white/80" : "text-[var(--dl-ink-3)]"}`}>{wd}</span>
                  <span className="text-[14px] font-bold tabular-nums">{d.getDate()}</span>
                </div>
                <span className="mt-1 h-3 text-[9px] font-bold tracking-wider text-[var(--dl-ink-3)]">{showMonth ? mon : ""}</span>
              </div>
            );
          })}
        </div>

        {/* 3-column compact bill cards */}
        {sortedBills.length === 0 ? (
          <p className="py-5 text-center text-[13.5px] text-[var(--dl-ink-3)]">No bills or subscriptions added yet.</p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {sortedBills.map((b) => {
              const paid = isPaid(b, now);
              const d = daysUntil(b.day, now);
              const hex = BILL_TONE_HEX[b.tone] ?? "#3451e8";
              const hi = hoverBillId === b.id;
              return (
                <div
                  key={b.id}
                  onMouseEnter={() => setHoverBillId(b.id)}
                  onMouseLeave={() => setHoverBillId(null)}
                  className="group flex items-center gap-3 rounded-[16px] border p-3 transition-all duration-200 hover:-translate-y-0.5"
                  style={{
                    background: "var(--dl-surface-2)",
                    borderColor: hi ? hex : "var(--dl-line)",
                  }}
                >
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] text-[13px] font-bold"
                    style={{ background: `${hex}22`, color: hex }}
                  >
                    {b.kind === "sub" ? <Repeat className="h-4 w-4" /> : b.name[0]?.toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={`truncate text-[13.5px] font-semibold ${paid ? "text-[var(--dl-ink-3)] line-through" : ""}`}>{b.name}</p>
                    <p className="truncate text-[11.5px] text-[var(--dl-ink-3)] tabular-nums">
                      {paid ? "Paid" : d === 0 ? "Due today" : `Due in ${d}d`} · {money(b.amount)}
                    </p>
                  </div>
                  <button
                    onClick={(e) => toggleBill(b.id, b.day, e)}
                    className={`dl-btn dl-btn-sm shrink-0 ${paid ? "text-[var(--dl-tone-green)]" : "dl-btn-ghost"}`}
                    style={paid ? { background: "var(--dl-soft-green)", borderColor: "transparent" } : undefined}
                  >
                    {paid ? <><Check className="h-3 w-3" /> Paid</> : "Mark as paid"}
                  </button>
                  <button
                    aria-label={`Delete ${b.name}`}
                    onClick={() => moneyStore.update((s) => ({ ...s, bills: s.bills.filter((x) => x.id !== b.id) }))}
                    className="hidden shrink-0 text-[var(--dl-ink-3)] group-hover:block hover:text-[var(--dl-coral)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {showAddBill && (
          <form onSubmit={addBill} className="mt-4 grid gap-2 rounded-2xl bg-[var(--dl-surface-2)] p-3 sm:grid-cols-[1.4fr_100px_76px_96px_auto]">
            <input className="dl-input h-9 bg-white" placeholder="Bill or subscription…" value={bName} onChange={(e) => setBName(e.target.value)} autoFocus />
            <input type="number" min="1" className="dl-input h-9 bg-white" placeholder={`${CURRENCY} amt`} value={bAmt} onChange={(e) => setBAmt(e.target.value)} />
            <input type="number" min="1" max="28" className="dl-input h-9 bg-white" placeholder="Day" value={bDay} onChange={(e) => setBDay(e.target.value)} />
            <Select value={bKind} onChange={(e) => setBKind(e.target.value as "bill" | "sub")}>
              <option value="bill">Bill</option>
              <option value="sub">Sub</option>
            </Select>
            <button className="dl-btn dl-btn-sm dl-btn-primary h-9 px-4" disabled={!bName.trim() || !Number(bAmt)}>
              Save
            </button>
          </form>
        )}
      </Panel>

      {/* Row 3: Individual Savings Jar cards side by side */}
      <div className="space-y-3">
        {m.jars.length === 0 ? (
          <Panel className="py-10 text-center">
            <p className="dl-display text-[24px] text-[var(--dl-ink-2)]">No savings jars yet</p>
            <p className="mt-1 text-[13px] text-[var(--dl-ink-3)]">Add a jar below to start filling your next goal.</p>
          </Panel>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {m.jars.map((j) => (
              <JarCard
                key={j.id}
                jar={j}
                now={now}
                coin={coinJar === j.id}
                onDeposit={(amt, e) => depositJar(j.id, amt, e)}
                onDelete={() => moneyStore.update((s) => ({ ...s, jars: s.jars.filter((x) => x.id !== j.id) }))}
              />
            ))}
          </div>
        )}

        <div className="flex justify-end">
          <button className="dl-btn dl-btn-sm dl-btn-ghost" onClick={() => setShowAddJar((v) => !v)}>
            <Plus className="h-3.5 w-3.5" /> {showAddJar ? "Cancel" : "Add savings jar"}
          </button>
        </div>

        {showAddJar && (
          <form onSubmit={addJar} className="flex flex-wrap items-center gap-2 rounded-[20px] border p-3.5" style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}>
            <div className="flex gap-1">
              {JAR_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setJEmoji(em)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[16px]"
                  style={{ background: jEmoji === em ? "var(--dl-surface-2)" : "transparent" }}
                >
                  {em}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5 px-1">
              {JAR_TONES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setJTone(t)}
                  className="h-5 w-5 rounded-full"
                  style={{
                    background: JAR_HEX[t],
                    outline: jTone === t ? "2px solid var(--dl-ink)" : undefined,
                    outlineOffset: 2,
                  }}
                />
              ))}
            </div>
            <input className="dl-input h-9 min-w-[150px] flex-1" placeholder="Jar name…" value={jName} onChange={(e) => setJName(e.target.value)} autoFocus />
            <input type="number" min="1" className="dl-input h-9 w-32" placeholder={`Goal (${CURRENCY})`} value={jGoal} onChange={(e) => setJGoal(e.target.value)} />
            <button className="dl-btn dl-btn-sm dl-btn-primary h-9 px-4" disabled={!jName.trim() || !Number(jGoal)}>
              Create jar
            </button>
          </form>
        )}
      </div>

      {/* Row 4: Six months of spending smooth spline chart */}
      <Panel>
        <PanelHead
          icon={TrendingDown}
          tone="sky"
          title="Six months of spending"
          sub={
            m.months.length > 0 && latestMonth
              ? `Averaging ${money(sixAvg)} a month · ${latestMonth.m} is ${Math.abs(underPct)}% ${underPct >= 0 ? "under" : "over"} budget`
              : "Track your monthly trend here"
          }
          right={
            <div className="flex items-center gap-4 text-[12px] font-medium text-[var(--dl-ink-2)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-3.5 rounded-full bg-[#7c5cff]" /> Spent
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0 w-3.5 border-t-2 border-dashed border-[#ff6c86]" /> Budget
              </span>
            </div>
          }
        />
        <SixMonthsChart months={m.months} budget={m.monthBudget} />
      </Panel>

      {/* Edit Budget bottom-sheet (mobile) / modal (desktop) */}
      <AnimatePresence>
        {budgetModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setBudgetModalOpen(false)}
            className="fixed inset-0 z-[85] flex items-end justify-center bg-black/45 p-0 backdrop-blur-[4px] sm:items-center sm:p-4"
          >
            <motion.form
              role="dialog"
              aria-modal="true"
              aria-labelledby="dl-budget-title"
              onSubmit={saveBudgets}
              initial={{ opacity: 0, y: 36, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 28, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 360, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[440px] rounded-t-[28px] border p-5 pb-[max(24px,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[28px] sm:p-6"
              style={{
                background: "var(--dl-surface)",
                borderColor: "var(--dl-line)",
                color: "var(--dl-ink)",
              }}
            >
              <div className="mx-auto mb-3.5 h-1.5 w-10 rounded-full bg-[var(--dl-line-2)] sm:hidden" />

              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="dl-eyebrow">Budget</p>
                  <h2 id="dl-budget-title" className="dl-display mt-1 text-[28px] leading-tight">
                    Set spending limits
                  </h2>
                  <p className="mt-0.5 text-[12.5px] text-[var(--dl-ink-3)]">
                    Increase or adjust your daily and monthly targets.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setBudgetModalOpen(false)}
                  aria-label="Close budget editor"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 space-y-4">
                {/* Daily budget */}
                <div
                  className="rounded-2xl border p-3.5"
                  style={{
                    background: "var(--dl-surface-2)",
                    borderColor: budgetFocus === "daily" ? "var(--dl-primary)" : "var(--dl-line)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="dl-daily-budget" className="text-[12.5px] font-semibold text-[var(--dl-ink)]">
                      Daily budget ({CURRENCY})
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftDaily(String(Math.max(1, Math.round((Number(draftMonthly) || m.monthBudget) / 30))))
                      }
                      className="text-[11px] font-semibold text-[var(--dl-primary)] hover:underline"
                    >
                      Match monthly ÷ 30
                    </button>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <span className="text-[16px] font-semibold text-[var(--dl-ink-3)]">{CURRENCY}</span>
                    <input
                      id="dl-daily-budget"
                      type="number"
                      min="1"
                      step="1"
                      autoFocus={budgetFocus === "daily"}
                      value={draftDaily}
                      onChange={(e) => setDraftDaily(e.target.value)}
                      className="dl-input h-11 flex-1 text-[17px] font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      placeholder="e.g. 500"
                    />
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {[-50, 50, 100, 500, 1000].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => bumpDraft("daily", d)}
                        className="dl-btn dl-btn-sm dl-btn-ghost h-8 px-2.5 text-[11.5px] tabular-nums"
                      >
                        {d > 0 ? `+${CURRENCY}${d}` : `−${CURRENCY}${Math.abs(d)}`}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Monthly budget */}
                <div
                  className="rounded-2xl border p-3.5"
                  style={{
                    background: "var(--dl-surface-2)",
                    borderColor: budgetFocus === "monthly" ? "var(--dl-primary)" : "var(--dl-line)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="dl-monthly-budget" className="text-[12.5px] font-semibold text-[var(--dl-ink)]">
                      Monthly budget ({CURRENCY})
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftMonthly(String(Math.max(1, Math.round((Number(draftDaily) || m.dailyBudget) * 30))))
                      }
                      className="text-[11px] font-semibold text-[var(--dl-primary)] hover:underline"
                    >
                      Match daily × 30
                    </button>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <span className="text-[16px] font-semibold text-[var(--dl-ink-3)]">{CURRENCY}</span>
                    <input
                      id="dl-monthly-budget"
                      type="number"
                      min="1"
                      step="1"
                      autoFocus={budgetFocus === "monthly"}
                      value={draftMonthly}
                      onChange={(e) => setDraftMonthly(e.target.value)}
                      className="dl-input h-11 flex-1 text-[17px] font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      placeholder="e.g. 15000"
                    />
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {[-500, 500, 1000, 5000, 10000].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => bumpDraft("monthly", d)}
                        className="dl-btn dl-btn-sm dl-btn-ghost h-8 px-2.5 text-[11.5px] tabular-nums"
                      >
                        {d > 0 ? `+${CURRENCY}${d.toLocaleString("en-IN")}` : `−${CURRENCY}${Math.abs(d).toLocaleString("en-IN")}`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBudgetModalOpen(false)}
                  className="dl-btn dl-btn-ghost"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!Number(draftDaily) && !Number(draftMonthly)}
                  className="dl-btn dl-btn-primary px-5 disabled:opacity-50"
                >
                  <Check className="h-4 w-4" />
                  Save budget
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
