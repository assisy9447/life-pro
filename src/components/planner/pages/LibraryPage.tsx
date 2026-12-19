"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bookmark,
  BookOpen,
  Calendar,
  CalendarDays,
  Check,
  Flame,
  Layers,
  Loader2,
  Play,
  Plus,
  ScanBarcode,
  Search,
  Star,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { Panel, PanelHead } from "../ui";
import { CountUp, RiseText, burst } from "../motion";
import { uid, type Tone } from "../store";
import {
  bookById,
  booksRead,
  finishCurrent,
  hasCover,
  libraryStore,
  patchBook,
  readPages,
  setPage,
  setStatus,
  startReading,
  type Book,
  type BookStatus,
} from "../data/library";
import BookCameraScanner, { type ScannedBookPayload } from "./BookCameraScanner";
import { fetchBookDetails, getOpenLibraryCoverUrl, upgradeToHttps } from "../data/bookLookup";

/* Rich deep book-spine gradients matching the screenshot palette */
const SPINE_STYLE: Record<Tone, { bg: string; cap: string; text: string }> = {
  blue: { bg: "linear-gradient(180deg, #1d4ed8 0%, #1734a8 55%, #122882 100%)", cap: "#60a5fa", text: "#eef4ff" },
  coral: { bg: "linear-gradient(180deg, #b91c2c 0%, #8f1423 55%, #6d0e1a 100%)", cap: "#f87171", text: "#ffecef" },
  ink: { bg: "linear-gradient(180deg, #334155 0%, #1e293b 55%, #0f172a 100%)", cap: "#94a3b8", text: "#e2e8f0" },
  green: { bg: "linear-gradient(180deg, #10b981 0%, #059669 55%, #047857 100%)", cap: "#6ee7b7", text: "#ecfdf5" },
  sky: { bg: "linear-gradient(180deg, #0284c7 0%, #0369a1 55%, #075985 100%)", cap: "#7dd3fc", text: "#e0f2fe" },
  violet: { bg: "linear-gradient(180deg, #4f46e5 0%, #3b2cb3 55%, #2a1d8a 100%)", cap: "#a5b4fc", text: "#eef2ff" },
  sun: { bg: "linear-gradient(180deg, #d97706 0%, #a16207 55%, #784805 100%)", cap: "#fcd34d", text: "#fef9c3" },
  pink: { bg: "linear-gradient(180deg, #9d174d 0%, #7f1240 55%, #5e0d30 100%)", cap: "#f472b6", text: "#fce7f3" },
};

const TICK_COLORS = [
  "#3b82f6", "#e11d48", "#f59e0b", "#10b981", "#06b6d4", "#8b5cf6", "#ec4899", "#0ea5e9",
];

function authorInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "BK";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function heatColor(v: number) {
  if (v <= 0) return "var(--dl-track)";
  if (v < 12) return "#164e63";
  if (v < 24) return "#0e7490";
  if (v < 36) return "#0284c7";
  return "#3730e3";
}

function readingStreak(heat: number[]) {
  let n = 0;
  for (let i = heat.length - 1; i >= 0; i--) {
    if ((heat[i] ?? 0) > 0) n++;
    else if (i < heat.length - 1) break;
  }
  return n;
}

/** Book cover preferring saved Google Books / Open Library HTTPS URL, with graceful fallback chain */
function BookCover({
  book,
  className = "h-[200px] w-[138px]",
  compact = false,
}: {
  book: Book;
  className?: string;
  compact?: boolean;
}) {
  const primarySrc =
    upgradeToHttps(book.coverUrl) ||
    book.cover ||
    (hasCover(book.id) ? `https://smartduke.studio/demo/dayline/covers/${book.id}.webp` : undefined);
  const openLibraryFallback = getOpenLibraryCoverUrl(book.isbn);
  const secondarySrc =
    openLibraryFallback && openLibraryFallback !== primarySrc ? openLibraryFallback : undefined;

  const [stage, setStage] = useState<"primary" | "secondary" | "none">("primary");

  useEffect(() => {
    setStage(primarySrc ? "primary" : secondarySrc ? "secondary" : "none");
  }, [primarySrc, secondarySrc]);

  const activeSrc =
    stage === "primary" ? primarySrc : stage === "secondary" ? secondarySrc : undefined;

  if (activeSrc) {
    return (
      <img
        src={activeSrc}
        alt={book.title}
        onError={() => {
          if (stage === "primary" && secondarySrc) {
            setStage("secondary");
          } else {
            setStage("none");
          }
        }}
        className={`shrink-0 rounded-xl object-cover shadow-lg ${className}`}
        draggable={false}
      />
    );
  }
  return (
    <div
      className={`flex shrink-0 flex-col justify-between overflow-hidden rounded-xl text-white shadow-lg ${compact ? "p-1.5" : "p-3.5"} ${className}`}
      style={{ background: SPINE_STYLE[book.tone].bg }}
    >
      {!compact && (
        <span className="truncate text-[10px] font-semibold tracking-[0.14em] uppercase opacity-80">
          {book.author}
        </span>
      )}
      <p className={`dl-display leading-tight ${compact ? "line-clamp-2 text-[9px]" : "text-[20px]"}`}>
        {book.title}
      </p>
    </div>
  );
}

function FormCoverPreview({
  title,
  coverUrl,
  fallbackCoverUrl,
}: {
  title: string;
  coverUrl?: string;
  fallbackCoverUrl?: string;
}) {
  const [stage, setStage] = useState<"primary" | "fallback" | "none">("primary");

  useEffect(() => {
    setStage(coverUrl ? "primary" : fallbackCoverUrl ? "fallback" : "none");
  }, [coverUrl, fallbackCoverUrl]);

  const src = stage === "primary" ? coverUrl : stage === "fallback" ? fallbackCoverUrl : undefined;

  if (src) {
    return (
      <img
        src={src}
        alt={title || "Cover preview"}
        onError={() => {
          if (stage === "primary" && fallbackCoverUrl && fallbackCoverUrl !== coverUrl) {
            setStage("fallback");
          } else {
            setStage("none");
          }
        }}
        className="h-[108px] w-[74px] shrink-0 rounded-lg object-cover shadow-md ring-1 ring-white/10"
      />
    );
  }

  return (
    <div
      className="flex h-[108px] w-[74px] shrink-0 flex-col items-center justify-center gap-1 rounded-lg border p-2 text-center text-[10px] text-[var(--dl-ink-3)]"
      style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
    >
      <BookOpen className="h-4.5 w-4.5 opacity-60" />
      <span className="line-clamp-2 leading-tight">{title || "Cover"}</span>
    </div>
  );
}

function SpineCoverAccent({ book }: { book: Book }) {
  const src = upgradeToHttps(book.coverUrl) || book.cover;
  const fallback = getOpenLibraryCoverUrl(book.isbn);
  const [stage, setStage] = useState<"primary" | "fallback" | "none">(() =>
    src ? "primary" : fallback ? "fallback" : "none",
  );

  useEffect(() => {
    setStage(src ? "primary" : fallback ? "fallback" : "none");
  }, [src, fallback]);

  const active = stage === "primary" ? src : stage === "fallback" ? fallback : undefined;
  if (!active || !src) return null;

  return (
    <>
      <img
        src={active}
        alt=""
        aria-hidden
        onError={() => {
          if (stage === "primary" && fallback && fallback !== src) setStage("fallback");
          else setStage("none");
        }}
        className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30 transition-opacity duration-200 group-hover:opacity-45"
        draggable={false}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-black/45 to-black/60"
      />
    </>
  );
}

export default function LibraryPage() {
  const lib = libraryStore.use() ?? libraryStore.get();
  const [filter, setFilter] = useState<"all" | BookStatus>("all");
  const [openBookId, setOpenBookId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanMode, setScanMode] = useState<"save" | "fill">("save");
  const [lookupQuery, setLookupQuery] = useState("");
  const [fetchingBook, setFetchingBook] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [newAuthor, setNewAuthor] = useState("");
  const [newIsbn, setNewIsbn] = useState("");
  const [newPages, setNewPages] = useState("280");
  const [newCoverUrl, setNewCoverUrl] = useState<string | undefined>(undefined);
  const [newFallbackCoverUrl, setNewFallbackCoverUrl] = useState<string | undefined>(undefined);
  const [newStatus, setNewStatus] = useState<BookStatus>("want");
  const [hoverDay, setHoverDay] = useState<number | null>(null);
  const [hoverHeat, setHoverHeat] = useState<number | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  const current = bookById(lib, lib.currentId);
  const readCount = booksRead(lib);
  const goal = Math.max(1, lib.goal || 24);
  const goalPct = Math.min(1, readCount / goal);
  const opened = bookById(lib, openBookId);
  const filtered = lib.books.filter((b) => filter === "all" || b.status === filter);
  const readShelfCount = lib.books.filter((b) => b.status === "read").length;
  const readingShelfCount = lib.books.filter((b) => b.status === "reading").length;
  const wantShelfCount = lib.books.filter((b) => b.status === "want").length;

  const log14 = lib.pagesLog.length ? lib.pagesLog : Array(14).fill(0);
  const maxLog = Math.max(24, ...log14);
  const total14 = log14.reduce((a, b) => a + b, 0);
  const avg14 = Math.round(total14 / Math.max(1, log14.length));
  const pace = Math.max(1, lib.pace || avg14 || 20);
  const streak = readingStreak(lib.heat);

  // Days left in the year & reading goal pace
  const now = new Date();
  const yearEnd = new Date(now.getFullYear(), 11, 31);
  const daysLeftYear = Math.max(0, Math.ceil((yearEnd.getTime() - now.getTime()) / 86_400_000));
  const toGo = Math.max(0, goal - readCount);
  const expectedByNow = Math.round(((365 - daysLeftYear) / 365) * goal);
  const diff = readCount - expectedByNow;
  const goalHeadline =
    readCount === 0
      ? "Fresh shelf. Pick a book."
      : toGo === 0
      ? "Goal reached!"
      : diff >= 0
      ? `${diff === 0 ? "Right on" : `${diff} ahead`}. Smooth pace.`
      : `${Math.abs(diff)} behind. Easy catch-up.`;

  // Estimated finish date for current book
  const pagesLeft = current ? Math.max(0, current.pages - current.page) : 0;
  const estDays = Math.ceil(pagesLeft / pace);
  const finishDate = new Date(now);
  finishDate.setDate(now.getDate() + estDays);
  const chapter = current ? Math.max(1, Math.round((current.page / Math.max(1, current.pages)) * 24)) : 1;

  const resetAddForm = () => {
    setLookupQuery("");
    setLookupError(null);
    setNewTitle("");
    setNewAuthor("");
    setNewIsbn("");
    setNewPages("280");
    setNewCoverUrl(undefined);
    setNewFallbackCoverUrl(undefined);
    setNewStatus("want");
  };

  const handleFetchDetails = async () => {
    const q = lookupQuery.trim() || newIsbn.trim() || newTitle.trim();
    if (!q) {
      setLookupError("Enter a book name or 10-/13-digit ISBN first.");
      return;
    }
    setFetchingBook(true);
    setLookupError(null);
    try {
      const result = await fetchBookDetails(q);
      setNewTitle(result.title);
      setNewAuthor(result.author);
      setNewIsbn(result.isbn || "");
      if (result.pageCount) setNewPages(String(result.pageCount));
      setNewCoverUrl(result.coverUrl);
      setNewFallbackCoverUrl(result.fallbackCoverUrl);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "Could not fetch book details.");
    } finally {
      setFetchingBook(false);
    }
  };

  const insertBookRecord = (payload: ScannedBookPayload) => {
    const id = uid();
    const tones: Tone[] = ["blue", "coral", "green", "violet", "sky", "sun", "pink"];
    const todayStr = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    const newBook: Book = {
      id,
      title: payload.title,
      author: payload.author,
      pages: payload.pages,
      page: payload.status === "read" ? payload.pages : 0,
      status: payload.status,
      tone: tones[lib.books.length % tones.length],
      motif: "moon",
      rating: 0,
      notes: "",
      h: 0.68 + (lib.books.length % 4) * 0.08,
      w: 44,
      finished: payload.status === "read" ? todayStr : undefined,
      isbn: payload.isbn,
      coverUrl: payload.coverUrl,
    };
    libraryStore.update((s) => {
      if (payload.status === "reading") {
        const prev = s.currentId;
        const queue = prev ? [prev, ...s.queue.filter((q) => q !== id)] : s.queue;
        return {
          ...s,
          currentId: id,
          queue,
          books: [
            ...s.books.map((x) => (x.id === prev ? { ...x, status: "want" as const } : x)),
            newBook,
          ],
        };
      }
      if (payload.status === "read") {
        return { ...s, books: [...s.books, newBook] };
      }
      return { ...s, books: [...s.books, newBook], queue: [id, ...s.queue] };
    });
  };

  const addBook = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    insertBookRecord({
      title: newTitle.trim(),
      author: newAuthor.trim() || "Unknown",
      pages: Math.max(20, Number(newPages) || 280),
      status: newStatus,
      isbn: newIsbn.trim() || undefined,
      coverUrl: newCoverUrl || newFallbackCoverUrl,
    });
    resetAddForm();
    setAdding(false);
  };

  const handleScannerResult = (payload: ScannedBookPayload) => {
    if (scanMode === "fill") {
      setNewTitle(payload.title);
      setNewAuthor(payload.author);
      setNewIsbn(payload.isbn || "");
      setNewPages(String(payload.pages || 280));
      setNewCoverUrl(payload.coverUrl);
      setNewFallbackCoverUrl(getOpenLibraryCoverUrl(payload.isbn));
      setLookupError(null);
      setAdding(true);
      return;
    }
    insertBookRecord(payload);
  };

  const removeBook = (id: string) => {
    libraryStore.update((s) => {
      const queue = s.queue.filter((q) => q !== id);
      const nextId = s.currentId === id ? queue[0] ?? null : s.currentId;
      return {
        ...s,
        currentId: nextId,
        queue: nextId && nextId !== s.currentId ? queue.slice(1) : queue,
        books: s.books
          .filter((x) => x.id !== id)
          .map((x) => (nextId && nextId !== s.currentId && x.id === nextId ? { ...x, status: "reading" } : x)),
      };
    });
    setOpenBookId(null);
  };

  const moveQueue = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0) return;
    libraryStore.update((s) => {
      const q = [...s.queue];
      const [item] = q.splice(from, 1);
      if (!item) return s;
      q.splice(to, 0, item);
      return { ...s, queue: q };
    });
  };

  const ringR = 46;
  const ringC = 2 * Math.PI * ringR;

  // Build 12 columns × 7 rows for the heatmap (oldest to newest)
  const heatArr = lib.heat.length === 84 ? lib.heat : [...Array(Math.max(0, 84 - lib.heat.length)).fill(0), ...lib.heat.slice(-84)];
  const heatDateLabel = (idx: number) => {
    const d = new Date(now);
    d.setDate(now.getDate() - (83 - idx));
    return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  };
  const day14Label = (idx: number) => {
    const d = new Date(now);
    d.setDate(now.getDate() - (log14.length - 1 - idx));
    return idx === log14.length - 1 ? "Today" : d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" });
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Minimal Editorial Header (no Spanish learning!) */}
      <motion.header
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="flex flex-col gap-4 pt-1 md:flex-row md:items-end md:justify-between"
      >
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.18em] text-[var(--dl-ink-3)] uppercase">
            Library
          </p>
          <h1 className="dl-display mt-1.5 text-[38px] leading-[1.02] tracking-[-0.02em] text-[var(--dl-ink)] sm:text-[48px]">
            <RiseText text="Reading" />
          </h1>
          <p className="mt-2 max-w-[520px] text-[13.5px] leading-relaxed text-[var(--dl-ink-3)]">
            {readCount} {readCount === 1 ? "book" : "books"} this year, one chapter at a time. Pull a book off the shelf, log your pages, and keep the streak warm.
          </p>
        </div>

        <motion.div
          whileHover={{ y: -2 }}
          transition={{ type: "spring", stiffness: 360, damping: 26 }}
          className="flex shrink-0 divide-x self-start overflow-hidden rounded-2xl border md:self-end"
          style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
        >
          <div className="px-4 py-2.5">
            <p className="dl-display text-[24px] leading-none tabular-nums text-[var(--dl-ink)]">
              <CountUp value={readCount} />
              <span className="text-[13px] text-[var(--dl-ink-3)]">/{goal}</span>
            </p>
            <p className="mt-1 text-[11px] font-medium whitespace-nowrap text-[var(--dl-ink-3)]">
              Books read
            </p>
          </div>
          <div className="px-4 py-2.5">
            <p className="dl-display flex items-center gap-1 text-[24px] leading-none tabular-nums text-[var(--dl-ink)]">
              <Flame className="h-4 w-4 text-[#f43f5e]" />
              <CountUp value={streak} />
              <span className="text-[13px] text-[var(--dl-ink-3)]">d</span>
            </p>
            <p className="mt-1 text-[11px] font-medium whitespace-nowrap text-[var(--dl-ink-3)]">
              Reading streak
            </p>
          </div>
        </motion.div>
      </motion.header>

      {/* Row 1: Reading now + Reading goal */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        {/* Reading now */}
        <Panel>
          <PanelHead
            icon={BookOpen}
            tone="blue"
            title="Reading now"
            sub={current ? `Chapter ${chapter} · ${pagesLeft} pages left` : "Pick a book from your shelf below"}
          />
          {current ? (
            <div className="flex flex-col gap-6 pt-1 sm:flex-row sm:items-center">
              {/* Tilted book cover with hanging red ribbon */}
              <motion.div
                whileHover={{ rotate: 0, y: -6, scale: 1.04 }}
                transition={{ type: "spring", stiffness: 300, damping: 22 }}
                className="relative mx-auto shrink-0 -rotate-2 cursor-pointer sm:mx-0"
                onClick={() => setOpenBookId(current.id)}
                title="Open book details"
              >
                <BookCover
                  book={current}
                  className="h-[238px] w-[166px] shadow-[0_24px_42px_-16px_rgba(0,0,0,0.65)]"
                />
                {/* Red silk ribbon hanging off the bottom */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute -bottom-6 left-1/2 h-9 w-[12px] -translate-x-1/2 rounded-b-[2px] shadow-md"
                  style={{
                    background: "linear-gradient(180deg, #dc2626 0%, #991b1b 100%)",
                    clipPath: "polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%)",
                  }}
                />
              </motion.div>

              <div className="flex min-w-0 flex-1 flex-col">
                <h2 className="dl-display text-[32px] leading-[1.08] tracking-[-0.015em] text-[var(--dl-ink)] sm:text-[36px]">
                  {current.title}
                </h2>
                <p className="mt-1 text-[13.5px] text-[var(--dl-ink-3)]">{current.author}</p>

                <div className="mt-5">
                  <div className="mb-1.5 flex items-baseline justify-between">
                    <span className="text-[12.5px] text-[var(--dl-ink-3)]">
                      Page <strong className="font-semibold text-[var(--dl-ink)] tabular-nums">{current.page}</strong> of{" "}
                      <span className="tabular-nums">{current.pages}</span>
                    </span>
                    <span className="dl-display text-[26px] leading-none tabular-nums text-[var(--dl-ink)]">
                      {Math.round((current.page / Math.max(1, current.pages)) * 100)}%
                    </span>
                  </div>
                  {/* Thick primary progress bar */}
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--dl-track)]">
                    <motion.div
                      className="h-full rounded-full"
                      style={{ background: "linear-gradient(90deg, #2563eb 0%, #4f46e5 100%)" }}
                      initial={false}
                      animate={{ width: `${Math.min(100, (current.page / Math.max(1, current.pages)) * 100)}%` }}
                      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </div>
                  {/* Draggable page scrubber */}
                  <input
                    type="range"
                    min={0}
                    max={current.pages}
                    value={current.page}
                    onChange={(e) => setPage(Number(e.target.value))}
                    aria-label="Scrub current page"
                    className="mt-2.5 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-[var(--dl-track)] accent-[#2563eb]"
                  />
                </div>

                <p className="mt-3 flex items-center gap-1.5 text-[12px] text-[var(--dl-ink-3)]">
                  <CalendarDays className="h-3.5 w-3.5" />
                  {pagesLeft === 0
                    ? "Finished! Mark it complete below."
                    : `Done by ${finishDate.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} at ${pace} pages a day`}
                </p>

                <div className="mt-4 flex flex-wrap gap-2.5">
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.03, y: -1 }}
                    whileTap={{ scale: 0.96 }}
                    className="dl-btn h-10 rounded-full px-5 text-[13px] font-semibold text-white shadow-md transition-shadow hover:shadow-[0_10px_22px_-10px_rgba(37,99,235,0.75)]"
                    style={{ background: "#3b5bdb" }}
                    onClick={(e) => {
                      readPages(10);
                      burst(e.clientX, e.clientY, { count: 10, word: "+10 pages" });
                    }}
                  >
                    +10 pages
                  </motion.button>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.03, y: -1 }}
                    whileTap={{ scale: 0.96 }}
                    className="dl-btn dl-btn-ghost h-10 rounded-full px-5 text-[13px] font-semibold"
                    onClick={(e) => {
                      finishCurrent();
                      burst(e.clientX, e.clientY, { count: 22, word: "Finished!" });
                    }}
                  >
                    <Check className="h-4 w-4" /> I finished it
                  </motion.button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <BookOpen className="h-9 w-9 text-[var(--dl-ink-3)] opacity-50" />
              <p className="dl-display mt-3 text-[24px] text-[var(--dl-ink-2)]">No active book</p>
              <p className="mt-1 text-[13px] text-[var(--dl-ink-3)]">
                Add a book to your shelf or tap Start on anything in Next up.
              </p>
            </div>
          )}
        </Panel>

        {/* Reading goal */}
        <Panel className="flex flex-col">
          <PanelHead
            icon={Target}
            tone="green"
            title="Reading goal"
            sub={`${goal} books in ${now.getFullYear()}`}
          />

          <div className="flex items-center gap-5 pt-1">
            {/* Circular teal/blue ring */}
            <motion.div
              whileHover={{ scale: 1.06 }}
              transition={{ type: "spring", stiffness: 320, damping: 24 }}
              className="relative flex h-[112px] w-[112px] shrink-0 items-center justify-center"
            >
              <svg viewBox="0 0 112 112" className="h-[112px] w-[112px] -rotate-90" aria-hidden>
                <defs>
                  <linearGradient id="dl-lib-goal" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#10b981" />
                    <stop offset="100%" stopColor="#0ea5e9" />
                  </linearGradient>
                </defs>
                <circle cx="56" cy="56" r={ringR} fill="none" stroke="var(--dl-track)" strokeWidth="9" />
                <motion.circle
                  cx="56"
                  cy="56"
                  r={ringR}
                  fill="none"
                  stroke="url(#dl-lib-goal)"
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={ringC}
                  initial={{ strokeDashoffset: ringC }}
                  animate={{ strokeDashoffset: ringC * (1 - goalPct) }}
                  transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                />
              </svg>
              <div className="absolute flex flex-col items-center text-center">
                <span className="dl-display text-[30px] leading-none tabular-nums text-[var(--dl-ink)]">
                  <CountUp value={readCount} />
                </span>
                <span className="mt-0.5 text-[10.5px] font-medium text-[var(--dl-ink-3)]">
                  of {goal} books
                </span>
              </div>
            </motion.div>

            <div className="min-w-0 flex-1">
              <p className="dl-display text-[22px] leading-tight text-[var(--dl-ink)]">{goalHeadline}</p>
              <p className="mt-1 text-[12px] text-[var(--dl-ink-3)]">
                {toGo} to go · {daysLeftYear} days left this year
              </p>
              {/* Tiny vertical spine ticks */}
              <div className="mt-3 flex flex-wrap gap-[3px]" aria-hidden>
                {Array.from({ length: Math.min(30, goal) }, (_, i) => {
                  const filled = i < readCount;
                  return (
                    <span
                      key={i}
                      className="h-4 w-[4px] rounded-[2px] transition-transform duration-150 hover:scale-y-125"
                      style={{
                        background: filled ? TICK_COLORS[i % TICK_COLORS.length] : "var(--dl-track)",
                        opacity: filled ? 0.95 : 0.65,
                      }}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          {/* 14-day pages bar chart */}
          <div className="mt-auto pt-6">
            <div className="mb-2 flex items-center justify-between text-[11px] font-semibold tracking-[0.1em] uppercase">
              <span className="text-[var(--dl-ink-3)]">
                {hoverDay != null ? `${day14Label(hoverDay)} · ${log14[hoverDay]} pages` : "Pages a day · last 14 days"}
              </span>
              <span className="tabular-nums text-[var(--dl-ink)]">{total14} pages</span>
            </div>

            <div className="relative flex h-[112px] items-end gap-1.5 pt-2" onMouseLeave={() => setHoverDay(null)}>
              {/* Dashed average line */}
              {avg14 > 0 && (
                <div
                  className="pointer-events-none absolute inset-x-0 border-t border-dashed border-white/15"
                  style={{ bottom: `${Math.min(92, (avg14 / maxLog) * 100)}%` }}
                >
                  <span className="absolute -top-4 left-0 text-[10px] font-semibold text-[var(--dl-ink-3)]">
                    avg {avg14}
                  </span>
                </div>
              )}
              {log14.map((v, i) => {
                const isToday = i === log14.length - 1;
                const active = hoverDay === i;
                return (
                  <div
                    key={i}
                    onMouseEnter={() => setHoverDay(i)}
                    className="group flex h-full flex-1 cursor-pointer items-end"
                  >
                    <motion.div
                      initial={{ height: 0 }}
                      animate={{ height: v === 0 ? "3px" : `${Math.max(8, (v / maxLog) * 100)}%` }}
                      transition={{ duration: 0.5, delay: i * 0.02, ease: [0.22, 1, 0.36, 1] }}
                      className={`w-full rounded-t-[6px] rounded-b-[2px] transition-all duration-150 ${active ? "brightness-125 -translate-y-0.5" : ""}`}
                      style={{
                        background:
                          v === 0
                            ? "var(--dl-track)"
                            : isToday
                            ? "linear-gradient(180deg, #6366f1 0%, #3b2cb3 100%)"
                            : "linear-gradient(180deg, #0ea5e9 0%, #0369a1 100%)",
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </Panel>
      </div>

      {/* Row 2: Your shelf (exact screenshot bookshelf with plant & lamp) */}
      <Panel className="overflow-hidden">
        <PanelHead
          icon={Bookmark}
          tone="violet"
          title="Your shelf"
          sub={`${filtered.length} ${filtered.length === 1 ? "book" : "books"} · hover to pull one out, tap to open it`}
          right={
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="flex items-center gap-0.5 rounded-full p-0.5"
                style={{ background: "var(--dl-surface-2)" }}
              >
                {(
                  [
                    { id: "all", label: `All ${lib.books.length}` },
                    { id: "read", label: `Read ${readShelfCount}` },
                    { id: "reading", label: `Reading ${readingShelfCount}` },
                    { id: "want", label: `Want ${wantShelfCount}` },
                  ] as const
                ).map((tab) => {
                  const on = filter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setFilter(tab.id)}
                      className="h-7 rounded-full px-3 text-[11.5px] font-semibold whitespace-nowrap transition-colors"
                      style={{
                        background: on ? "var(--dl-surface)" : "transparent",
                        color: on ? "var(--dl-ink)" : "var(--dl-ink-3)",
                        boxShadow: on ? "0 1px 3px rgba(0,0,0,0.2)" : undefined,
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
              <motion.button
                type="button"
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                className="dl-btn dl-btn-sm dl-btn-ghost h-8 whitespace-nowrap"
                onClick={() => {
                  setScanMode("save");
                  setScanOpen(true);
                }}
                title="Scan an ISBN barcode with your camera"
              >
                <ScanBarcode className="h-3.5 w-3.5" /> Scan Barcode
              </motion.button>
              <motion.button
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                className="dl-btn dl-btn-sm dl-btn-primary h-8"
                onClick={() => setAdding((v) => !v)}
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </motion.button>
            </div>
          }
        />

        <AnimatePresence>
          {adding && (
            <motion.form
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              onSubmit={addBook}
              className="mb-4 overflow-hidden rounded-2xl border bg-[var(--dl-surface-2)] p-3.5"
              style={{ borderColor: "var(--dl-line)" }}
            >
              {/* Search / Fetch / Scan row */}
              <div className="flex flex-wrap items-center gap-2 pb-3 border-b" style={{ borderColor: "var(--dl-line)" }}>
                <div className="relative min-w-[180px] flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--dl-ink-3)]" />
                  <input
                    className="dl-input h-9 w-full pl-9 text-[13px]"
                    placeholder="Search by ISBN-10/13 or book name…"
                    value={lookupQuery}
                    onChange={(e) => {
                      setLookupQuery(e.target.value);
                      if (lookupError) setLookupError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleFetchDetails();
                      }
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleFetchDetails()}
                  disabled={fetchingBook}
                  className="dl-btn dl-btn-sm dl-btn-primary h-9 whitespace-nowrap px-3.5 disabled:opacity-60"
                >
                  {fetchingBook ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Fetching…
                    </>
                  ) : (
                    "Fetch Details"
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScanMode("fill");
                    setScanOpen(true);
                  }}
                  className="dl-btn dl-btn-sm dl-btn-ghost h-9 whitespace-nowrap px-3.5"
                >
                  <ScanBarcode className="h-3.5 w-3.5" /> Scan Barcode
                </button>
              </div>

              {lookupError && (
                <p role="alert" className="mt-2.5 text-[12px] font-medium text-rose-500">
                  {lookupError}
                </p>
              )}

              {/* Cover preview + editable fields */}
              <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-start">
                <FormCoverPreview
                  title={newTitle}
                  coverUrl={newCoverUrl}
                  fallbackCoverUrl={newFallbackCoverUrl}
                />

                <div className="flex-1 space-y-2.5">
                  <div className="grid gap-2 sm:grid-cols-[1.4fr_1fr]">
                    <input
                      className="dl-input h-9"
                      placeholder="Book title"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      autoFocus
                    />
                    <input
                      className="dl-input h-9"
                      placeholder="Author"
                      value={newAuthor}
                      onChange={(e) => setNewAuthor(e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-[1fr_104px] gap-2 sm:grid-cols-[1fr_104px_auto]">
                    <input
                      className="dl-input h-9 tabular-nums"
                      placeholder="ISBN (optional)"
                      value={newIsbn}
                      onChange={(e) => setNewIsbn(e.target.value)}
                    />
                    <input
                      type="number"
                      min={20}
                      className="dl-input h-9 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      placeholder="Total pages"
                      value={newPages}
                      onChange={(e) => setNewPages(e.target.value)}
                    />
                    <select
                      aria-label="Shelf status"
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value as BookStatus)}
                      className="dl-input col-span-2 h-9 cursor-pointer px-3 text-[12.5px] sm:col-span-1"
                    >
                      <option value="want">Up next</option>
                      <option value="reading">Reading now</option>
                      <option value="read">Read</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        resetAddForm();
                        setAdding(false);
                      }}
                      className="dl-btn dl-btn-sm dl-btn-ghost h-8 px-3"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="dl-btn dl-btn-sm dl-btn-primary h-8 px-4 disabled:opacity-50"
                      disabled={!newTitle.trim()}
                    >
                      Save book
                    </button>
                  </div>
                </div>
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        {/* Illustrated Bookshelf Ledge */}
        <div className="relative pt-4">
          <div className="dl-hscroll flex min-h-[260px] items-end gap-[5px] overflow-x-auto px-4 pt-6 pb-0">
            {/* Decorative terracotta potted plant on the left */}
            <motion.svg
              whileHover={{ rotate: 2 }}
              transition={{ type: "spring", stiffness: 200, damping: 14 }}
              viewBox="0 0 64 118"
              className="mr-3 h-[112px] w-[58px] shrink-0 origin-bottom"
              aria-hidden
            >
              {/* Leaves */}
              <path d="M32 76 C22 52 10 38 4 22 C16 32 27 46 32 66 Z" fill="#15803d" />
              <path d="M32 74 C28 46 28 24 31 6 C36 24 36 46 34 68 Z" fill="#22c55e" />
              <path d="M32 76 C42 50 52 38 60 20 C50 36 40 50 33 68 Z" fill="#16a34a" />
              <path d="M31 76 C18 62 12 50 6 44 C18 52 25 62 32 74 Z" fill="#14532d" />
              <path d="M33 76 C45 62 52 50 58 44 C46 52 39 62 32 74 Z" fill="#15803d" />
              {/* Pot rim & body */}
              <rect x="13" y="75" width="38" height="9" rx="2" fill="#dc4e3c" />
              <path d="M17 84 H47 L42 118 H22 Z" fill="#b83c2d" />
            </motion.svg>

            {filtered.length === 0 ? (
              <p className="flex-1 py-16 text-center text-[13.5px] text-[var(--dl-ink-3)]">
                No books on this shelf yet. Click Add to start your library.
              </p>
            ) : (
              filtered.map((b, i) => {
                const hPx = Math.round(148 + b.h * 92);
                const sp = SPINE_STYLE[b.tone];
                const isCur = b.id === lib.currentId;
                return (
                  <motion.button
                    key={b.id}
                    type="button"
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0, rotate: isCur && filter === "all" ? -2.5 : 0 }}
                    whileHover={{
                      y: -20,
                      rotate: isCur ? 0 : i % 2 === 0 ? -1.5 : 1.5,
                      scale: 1.03,
                      zIndex: 20,
                    }}
                    whileTap={{ scale: 0.98 }}
                    transition={{ type: "spring", stiffness: 320, damping: 22 }}
                    onClick={() => setOpenBookId(b.id)}
                    title={`${b.title} — ${b.author} (${b.pages}p)`}
                    className={`group relative flex shrink-0 flex-col items-center justify-between overflow-hidden rounded-t-[6px] py-2.5 shadow-[inset_2px_0_0_rgba(255,255,255,0.14),inset_-2px_0_0_rgba(0,0,0,0.22),0_10px_20px_-10px_rgba(0,0,0,0.65)] transition-shadow hover:shadow-[0_18px_32px_-8px_rgba(0,0,0,0.75)] ${isCur ? "mr-1.5" : ""}`}
                    style={{
                      width: Math.max(32, b.w),
                      height: hPx,
                      background: sp.bg,
                      color: sp.text,
                    }}
                  >
                    <SpineCoverAccent book={b} />
                    {/* Top cap band / ribbon */}
                    <span
                      className="relative z-10 h-[3px] w-[72%] rounded-full opacity-55"
                      style={{ background: sp.cap }}
                      aria-hidden
                    />
                    {isCur && (
                      <span
                        aria-hidden
                        className="absolute top-0 right-2 z-10 h-8 w-[8px] rounded-b-[1px] bg-[#ef4444] shadow-sm"
                        style={{ clipPath: "polygon(0 0, 100% 0, 100% 100%, 50% 78%, 0 100%)" }}
                      />
                    )}
                    {/* Vertical title */}
                    <span
                      className="dl-display relative z-10 line-clamp-1 flex-1 px-0.5 py-2 text-[13px] leading-none tracking-[0.02em] whitespace-nowrap opacity-95"
                      style={{ writingMode: "vertical-rl", transform: "rotate(180deg)", maxHeight: hPx - 46 }}
                    >
                      {b.title}
                    </span>
                    {/* Bottom initials pill */}
                    <span className="relative z-10 flex w-full items-center justify-center border-t border-white/15 pt-1.5 text-[9px] font-bold tracking-[0.08em] opacity-80">
                      {authorInitials(b.author)}
                    </span>
                  </motion.button>
                );
              })
            )}

            {/* Small dark bookend arch lamp with glowing amber dot */}
            <motion.svg
              whileHover={{ y: -3 }}
              transition={{ type: "spring", stiffness: 320, damping: 20 }}
              viewBox="0 0 44 102"
              className="ml-4 h-[100px] w-[42px] shrink-0"
              aria-hidden
            >
              <path d="M4 102 V26 C4 12 40 12 40 26 V102 Z" fill="#0d1326" />
              <circle cx="22" cy="30" r="14" fill="rgba(251,191,36,0.16)" />
              <circle cx="22" cy="30" r="7.5" fill="#fbbf24" />
              <rect x="6" y="88" width="32" height="4" rx="2" fill="#94a3b8" opacity="0.6" />
            </motion.svg>
          </div>

          {/* Shelf ledge */}
          <div
            className="h-[14px] w-full rounded-full shadow-[0_8px_20px_-6px_rgba(0,0,0,0.6)]"
            style={{ background: "linear-gradient(180deg, #273255 0%, #151c33 65%, #0b0f1e 100%)" }}
            aria-hidden
          />
        </div>
      </Panel>

      {/* Row 3: Next up + Last 12 weeks heatmap */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Next up (draggable reorder queue) */}
        <Panel>
          <PanelHead
            icon={Layers}
            tone="violet"
            title="Next up"
            sub={`${lib.queue.length} ${lib.queue.length === 1 ? "book" : "books"} in the pile · drag to reorder`}
          />
          {lib.queue.length === 0 ? (
            <p className="py-10 text-center text-[13.5px] text-[var(--dl-ink-3)]">
              Your reading pile is empty. Add a book above or mark one as Want.
            </p>
          ) : (
            <div className="divide-y divide-[var(--dl-line)]">
              {lib.queue.map((id, i) => {
                const b = bookById(lib, id);
                if (!b) return null;
                const isOver = overIdx === i && dragIdx !== null && dragIdx !== i;
                return (
                  <motion.div
                    key={id}
                    layout
                    draggable
                    onDragStart={() => setDragIdx(i)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setOverIdx(i);
                    }}
                    onDragLeave={() => setOverIdx((cur) => (cur === i ? null : cur))}
                    onDrop={() => {
                      if (dragIdx !== null) moveQueue(dragIdx, i);
                      setDragIdx(null);
                      setOverIdx(null);
                    }}
                    onDragEnd={() => {
                      setDragIdx(null);
                      setOverIdx(null);
                    }}
                    className={`group flex cursor-grab items-center gap-3.5 rounded-xl px-1.5 py-2.5 transition-all duration-150 hover:bg-[var(--dl-surface-2)]/75 active:cursor-grabbing ${isOver ? "ring-2 ring-[var(--dl-primary)]/50" : ""}`}
                  >
                    <span className="w-4 shrink-0 text-center text-[12px] font-semibold tabular-nums text-[var(--dl-ink-3)]">
                      {i + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpenBookId(b.id)}
                      className="shrink-0 transition-transform duration-200 group-hover:scale-105"
                      aria-label={`Inspect ${b.title}`}
                    >
                      <BookCover book={b} compact className="h-[52px] w-[38px] rounded-[7px]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setOpenBookId(b.id)}
                      className="min-w-0 flex-1 text-left transition-transform duration-150 group-hover:translate-x-0.5"
                    >
                      <p className="truncate text-[14px] font-semibold text-[var(--dl-ink)]">{b.title}</p>
                      <p className="truncate text-[12px] text-[var(--dl-ink-3)]">
                        {b.author} · {b.pages}p
                      </p>
                    </button>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.06, y: -1 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={(e) => {
                        startReading(b.id);
                        burst(e.clientX, e.clientY, { count: 10, word: "Started!" });
                      }}
                      className="dl-btn dl-btn-sm dl-btn-ghost h-8 shrink-0 gap-1.5 rounded-full px-3.5 text-[12px] font-semibold transition-colors hover:border-[var(--dl-primary)]/45"
                    >
                      <Play className="h-3 w-3" /> Start
                    </motion.button>
                  </motion.div>
                );
              })}
            </div>
          )}
        </Panel>

        {/* Last 12 weeks (84-day heatmap) */}
        <Panel className="flex flex-col">
          <PanelHead
            icon={Calendar}
            tone="sky"
            title="Last 12 weeks"
            sub="One square a day, darker means more pages"
            right={
              <span className="dl-chip dl-chip-sky font-semibold">
                <Flame className="h-3 w-3" /> {streak}-day run
              </span>
            }
          />
          <div className="grid grid-cols-12 gap-1.5 pt-1" onMouseLeave={() => setHoverHeat(null)}>
            {heatArr.map((v, i) => {
              const isToday = i === heatArr.length - 1;
              return (
                <motion.div
                  key={i}
                  whileHover={{ scale: 1.18, zIndex: 5 }}
                  transition={{ type: "spring", stiffness: 420, damping: 22 }}
                  onMouseEnter={() => setHoverHeat(i)}
                  className="aspect-square cursor-pointer rounded-[6px] transition-[filter] duration-150 hover:brightness-125"
                  style={{
                    background: heatColor(v),
                    boxShadow: isToday ? "0 0 0 2px var(--dl-surface), 0 0 0 3.5px #6366f1" : undefined,
                  }}
                  title={`${heatDateLabel(i)}: ${v} pages`}
                />
              );
            })}
          </div>
          <div className="mt-auto flex items-center justify-between pt-4 text-[11.5px] text-[var(--dl-ink-3)]">
            <span className="font-medium">
              {hoverHeat != null ? `${heatDateLabel(hoverHeat)} · ${heatArr[hoverHeat]} pages` : "Hover a day"}
            </span>
            <span className="flex items-center gap-1.5">
              <span>Less</span>
              {[0, 6, 16, 28, 42].map((lvl) => (
                <span
                  key={lvl}
                  className="h-2.5 w-2.5 rounded-[3px]"
                  style={{ background: heatColor(lvl) }}
                />
              ))}
              <span>More</span>
            </span>
          </div>
        </Panel>
      </div>

      {/* Book Detail Modal */}
      <AnimatePresence>
        {opened && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpenBookId(null)}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          >
            <motion.div
              initial={{ scale: 0.94, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[490px] rounded-[26px] border p-6 shadow-2xl"
              style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)", color: "var(--dl-ink)" }}
            >
              <div className="flex items-start gap-4">
                <BookCover book={opened} className="h-[146px] w-[102px]" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="dl-display text-[26px] leading-tight">{opened.title}</h3>
                    <button
                      onClick={() => setOpenBookId(null)}
                      aria-label="Close"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="text-[13px] text-[var(--dl-ink-3)]">
                    {opened.author} · {opened.pages} pages
                    {opened.finished ? ` · Finished ${opened.finished}` : ""}
                  </p>
                  {opened.isbn && (
                    <p className="mt-0.5 text-[11.5px] tabular-nums text-[var(--dl-ink-3)]">
                      ISBN {opened.isbn}
                    </p>
                  )}
                  <div className="mt-3 flex gap-1">
                    {[1, 2, 3, 4, 5].map((r) => (
                      <button
                        key={r}
                        onClick={() => patchBook(opened.id, { rating: r })}
                        aria-label={`Rate ${r} stars`}
                        className="transition-transform hover:scale-115"
                      >
                        <Star
                          className="h-4 w-4"
                          fill={r <= opened.rating ? "#ffc53d" : "none"}
                          color={r <= opened.rating ? "#d48a00" : "var(--dl-ink-3)"}
                        />
                      </button>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {(["reading", "read", "want"] as const).map((st) => (
                      <button
                        key={st}
                        onClick={() => setStatus(opened.id, st)}
                        className="dl-btn dl-btn-sm capitalize"
                        style={{
                          background: opened.status === st ? "var(--dl-primary)" : "var(--dl-surface-2)",
                          color: opened.status === st ? "#fff" : "var(--dl-ink)",
                        }}
                      >
                        {st === "want" ? "Up next" : st}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <textarea
                className="dl-input mt-4 min-h-[88px] w-full resize-none py-2 text-[13.5px]"
                placeholder="Notes, favourite lines, thoughts…"
                value={opened.notes}
                onChange={(e) => patchBook(opened.id, { notes: e.target.value })}
              />
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => removeBook(opened.id)}
                  className="dl-btn dl-btn-sm dl-btn-ghost text-[var(--dl-coral)] hover:border-[var(--dl-coral)]/40"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove book
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <BookCameraScanner
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        onSave={handleScannerResult}
        mode={scanMode}
      />
    </div>
  );
}
