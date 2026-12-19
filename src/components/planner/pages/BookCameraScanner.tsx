"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import {
  BookOpen,
  Camera,
  Check,
  ImagePlus,
  Loader2,
  RefreshCw,
  ScanBarcode,
  Search,
  SwitchCamera,
  X,
} from "lucide-react";
import { burst } from "../motion";
import type { BookStatus } from "../data/library";
import { fetchBookDetails, normalizeIsbn } from "../data/bookLookup";

export interface ScannedBookPayload {
  title: string;
  author: string;
  pages: number;
  status: BookStatus;
  isbn?: string;
  coverUrl?: string;
}

type Phase = "camera" | "fetching" | "detected" | "no-camera";

function safeDomId(rawId: string): string {
  return `dl-isbn-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

function getCameraErrorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (/notallowed|permission|denied/i.test(msg)) {
    return "Camera permission denied. Allow camera access in your browser settings, or upload a barcode photo / search by ISBN below.";
  }
  if (/notfound|no camera|requested device not found/i.test(msg)) {
    return "No camera found on this device. Upload a barcode photo or type an ISBN below.";
  }
  if (/notreadable|in use|abort/i.test(msg)) {
    return "Camera is currently in use by another app. Close it and try again, or enter the ISBN below.";
  }
  return "Could not start the camera. You can upload a barcode photo or enter an ISBN below.";
}

const SCAN_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
];

function PreviewCover({
  title,
  author,
  coverUrl,
  fallbackCoverUrl,
}: {
  title: string;
  author: string;
  coverUrl?: string;
  fallbackCoverUrl?: string;
}) {
  const [stage, setStage] = useState<"primary" | "fallback" | "none">("primary");

  useEffect(() => {
    setStage(coverUrl ? "primary" : fallbackCoverUrl ? "fallback" : "none");
  }, [coverUrl, fallbackCoverUrl]);

  const activeSrc =
    stage === "primary" ? coverUrl : stage === "fallback" ? fallbackCoverUrl : undefined;

  if (activeSrc) {
    return (
      <img
        src={activeSrc}
        alt={title || "Book cover"}
        onError={() => {
          if (stage === "primary" && fallbackCoverUrl && fallbackCoverUrl !== coverUrl) {
            setStage("fallback");
          } else {
            setStage("none");
          }
        }}
        className="h-[148px] w-[104px] rounded-xl object-cover shadow-lg ring-2 ring-emerald-500/40"
      />
    );
  }

  return (
    <div
      className="flex h-[148px] w-[104px] flex-col justify-between rounded-xl p-2.5 text-white shadow-lg ring-2 ring-emerald-500/40"
      style={{ background: "linear-gradient(160deg, #1d4ed8 0%, #3b2cb3 100%)" }}
    >
      <BookOpen className="h-5 w-5 opacity-80" />
      <div className="min-w-0">
        <p className="line-clamp-3 text-[11px] font-semibold leading-tight">{title || "Book"}</p>
        {author && <p className="mt-0.5 truncate text-[9.5px] opacity-75">{author}</p>}
      </div>
    </div>
  );
}

export default function BookCameraScanner({
  open,
  onClose,
  onSave,
  mode = "save",
}: {
  open: boolean;
  onClose: () => void;
  onSave: (book: ScannedBookPayload) => void;
  /** "save" adds straight to shelf; "fill" sends details back into the Add Book form for review. */
  mode?: "save" | "fill";
}) {
  const reactId = useId();
  const readerId = safeDomId(reactId);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const runningRef = useRef(false);
  const startingRef = useRef(false);
  const handledCodeRef = useRef(false);
  const savingRef = useRef(false);
  const mountedRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [phase, setPhase] = useState<Phase>("camera");
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [statusNote, setStatusNote] = useState("Point at an ISBN barcode on the back cover");
  const [error, setError] = useState<string | null>(null);
  const [manualQuery, setManualQuery] = useState("");
  const [detectedCode, setDetectedCode] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [isbn, setIsbn] = useState("");
  const [pages, setPages] = useState("280");
  const [coverUrl, setCoverUrl] = useState<string | undefined>(undefined);
  const [fallbackCoverUrl, setFallbackCoverUrl] = useState<string | undefined>(undefined);
  const [source, setSource] = useState<"google" | "openlibrary" | "none">("none");
  const [status, setStatus] = useState<BookStatus>("want");
  const [justLocked, setJustLocked] = useState(false);

  const stopScanner = useCallback(async () => {
    const instance = scannerRef.current;
    if (!instance) return;
    if (runningRef.current) {
      runningRef.current = false;
      try {
        await instance.stop();
      } catch {
        // Scanner may already be stopped
      }
    }
    try {
      instance.clear();
    } catch {
      // Container may already be cleared/unmounted
    }
    scannerRef.current = null;
  }, []);

  const lookupBook = useCallback(
    async (rawQuery: string, fromBarcode: boolean) => {
      const cleaned = rawQuery.trim();
      if (!cleaned) return;

      await stopScanner();
      setError(null);
      setDetectedCode(fromBarcode ? cleaned : null);
      setPhase("fetching");
      setStatusNote(fromBarcode ? `Looking up barcode ${cleaned}…` : `Searching for "${cleaned}"…`);

      try {
        const result = await fetchBookDetails(cleaned);
        if (!mountedRef.current) return;
        setTitle(result.title);
        setAuthor(result.author);
        setIsbn(result.isbn || normalizeIsbn(cleaned) || "");
        setPages(result.pageCount ? String(result.pageCount) : "280");
        setCoverUrl(result.coverUrl);
        setFallbackCoverUrl(result.fallbackCoverUrl);
        setSource(result.source);
        setJustLocked(true);
        setPhase("detected");
        setStatusNote("Book details found!");
        window.setTimeout(() => {
          if (mountedRef.current) setJustLocked(false);
        }, 850);
      } catch (err) {
        if (!mountedRef.current) return;
        const msg = err instanceof Error ? err.message : "Could not find book details.";
        setError(msg);
        // Let the user still save manually with the scanned ISBN pre-filled
        const validIsbn = normalizeIsbn(cleaned);
        if (validIsbn) {
          setIsbn(validIsbn);
        }
        setPhase("no-camera");
        setStatusNote("Couldn't auto-fill — try another search or enter manually.");
      }
    },
    [stopScanner],
  );

  const startScanner = useCallback(
    async (cameraMode: "environment" | "user") => {
      if (startingRef.current) return;
      startingRef.current = true;
      await stopScanner();
      if (!mountedRef.current) {
        startingRef.current = false;
        return;
      }

      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setPhase("no-camera");
        setError("Camera access isn't supported in this browser. Upload a barcode photo or search below.");
        setStatusNote("Use photo upload or search by ISBN");
        startingRef.current = false;
        return;
      }

      // Wait briefly for the viewfinder DOM element to mount after switching back from detected card
      let container: HTMLElement | null = document.getElementById(readerId);
      for (let attempt = 0; !container && attempt < 12; attempt++) {
        await new Promise((r) => window.setTimeout(r, 40));
        if (!mountedRef.current) {
          startingRef.current = false;
          return;
        }
        container = document.getElementById(readerId);
      }
      if (!container) {
        startingRef.current = false;
        return;
      }

      handledCodeRef.current = false;
      setError(null);
      setPhase("camera");
      setStatusNote("Point at an ISBN barcode on the back cover");

      try {
        const instance = new Html5Qrcode(readerId, {
          formatsToSupport: SCAN_FORMATS,
          verbose: false,
        });
        scannerRef.current = instance;

        await instance.start(
          { facingMode: cameraMode },
          {
            fps: 10,
            qrbox: (viewW: number, viewH: number) => ({
              width: Math.max(180, Math.min(340, Math.floor(viewW * 0.8))),
              height: Math.max(96, Math.min(180, Math.floor(viewH * 0.44))),
            }),
            aspectRatio: 4 / 3,
          },
          (decodedText) => {
            if (handledCodeRef.current) return;
            const trimmed = decodedText.trim();
            if (!trimmed) return;
            handledCodeRef.current = true;
            const normalized = normalizeIsbn(trimmed) ?? trimmed;
            void lookupBook(normalized, true);
          },
          () => {
            // Frame had no barcode — expected while aiming
          },
        );

        runningRef.current = true;
        if (!mountedRef.current) {
          await stopScanner();
        }
      } catch (err) {
        await stopScanner();
        if (mountedRef.current) {
          setPhase("no-camera");
          setError(getCameraErrorMessage(err));
          setStatusNote("Camera unavailable — search or upload below");
        }
      } finally {
        startingRef.current = false;
      }
    },
    [lookupBook, readerId, stopScanner],
  );

  // Boot camera when modal opens, stop immediately on close/unmount
  useEffect(() => {
    mountedRef.current = open;
    if (!open) {
      void stopScanner();
      return;
    }

    handledCodeRef.current = false;
    savingRef.current = false;
    setPhase("camera");
    setStatusNote("Point at an ISBN barcode on the back cover");
    setError(null);
    setDetectedCode(null);
    setManualQuery("");
    setTitle("");
    setAuthor("");
    setIsbn("");
    setPages("280");
    setCoverUrl(undefined);
    setFallbackCoverUrl(undefined);
    setSource("none");
    setStatus("want");
    setJustLocked(false);

    // Defer one tick so the modal DOM node with `readerId` is mounted
    const timer = window.setTimeout(() => {
      if (mountedRef.current) {
        void startScanner(facing);
      }
    }, 80);

    return () => {
      mountedRef.current = false;
      window.clearTimeout(timer);
      void stopScanner();
    };
  }, [open, facing, startScanner, stopScanner]);

  // Escape key closes modal and stops camera
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setError(null);
    await stopScanner();
    setPhase("fetching");
    setStatusNote("Reading barcode from photo…");

    const tempId = `${readerId}-file`;
    let tempEl = document.getElementById(tempId);
    if (!tempEl) {
      tempEl = document.createElement("div");
      tempEl.id = tempId;
      tempEl.style.display = "none";
      document.body.appendChild(tempEl);
    }

    try {
      const tempScanner = new Html5Qrcode(tempId, {
        formatsToSupport: SCAN_FORMATS,
        verbose: false,
      });
      const decoded = await tempScanner.scanFile(file, false);
      tempScanner.clear();
      const normalized = normalizeIsbn(decoded) ?? decoded.trim();
      await lookupBook(normalized, true);
    } catch {
      setPhase("no-camera");
      setError("No readable ISBN barcode found in that image. Try a clearer photo or search by ISBN/title below.");
      setStatusNote("No barcode spotted");
    } finally {
      tempEl?.remove();
    }
  };

  const handleManualLookup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualQuery.trim()) return;
    void lookupBook(manualQuery, Boolean(normalizeIsbn(manualQuery)));
  };

  const handleRescan = () => {
    handledCodeRef.current = false;
    savingRef.current = false;
    setError(null);
    setDetectedCode(null);
    setManualQuery("");
    setTitle("");
    setAuthor("");
    setIsbn("");
    setPages("280");
    setCoverUrl(undefined);
    setFallbackCoverUrl(undefined);
    setSource("none");
    setJustLocked(false);
    setPhase("camera");
    setStatusNote("Point at an ISBN barcode on the back cover");
    window.setTimeout(() => {
      if (mountedRef.current) {
        void startScanner(facing);
      }
    }, 60);
  };

  const commitBook = (anchor: HTMLElement | null, scanNext: boolean) => {
    if (!title.trim() || savingRef.current) return;
    savingRef.current = true;
    if (mode === "save" && anchor) {
      const rect = anchor.getBoundingClientRect();
      burst(rect.left + rect.width / 2, rect.top + 40, { count: 22, word: "Added!" });
    }
    onSave({
      title: title.trim(),
      author: author.trim() || "Unknown",
      pages: Math.max(20, Number(pages) || 280),
      status,
      isbn: isbn.trim() || undefined,
      coverUrl: coverUrl || fallbackCoverUrl,
    });
    if (scanNext && mode === "save") {
      handleRescan();
      return;
    }
    setPhase("camera");
    setTitle("");
    setAuthor("");
    setIsbn("");
    setDetectedCode(null);
    savingRef.current = false;
    onClose();
  };

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    commitBook(e.currentTarget as HTMLFormElement, false);
  };

  const isFetching = phase === "fetching";
  const isDetected = phase === "detected";
  const bracketColor = isDetected
    ? "#10b981"
    : isFetching
      ? "#38bdf8"
      : "rgba(255,255,255,0.88)";

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-[85] flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-5"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Scan book ISBN barcode"
            initial={{ opacity: 0, scale: 0.96, y: 36 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 28 }}
            transition={{ type: "spring", stiffness: 360, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92dvh] w-full max-w-[540px] flex-col overflow-hidden rounded-t-[28px] border pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-[28px] sm:pb-0"
            style={{
              background: "var(--dl-surface)",
              borderColor: "var(--dl-line)",
              color: "var(--dl-ink)",
            }}
          >
            <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-[var(--dl-line-2)] sm:hidden" />
            {/* Header */}
            <div
              className="flex items-center justify-between gap-3 border-b px-5 py-3.5"
              style={{ borderColor: "var(--dl-line)" }}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-9 w-9 items-center justify-center rounded-xl"
                  style={{
                    background: isDetected
                      ? "color-mix(in srgb, #10b981 18%, transparent)"
                      : "var(--dl-primary-soft)",
                    color: isDetected ? "#10b981" : "var(--dl-primary)",
                  }}
                >
                  {isDetected ? (
                    <Check className="h-4.5 w-4.5" strokeWidth={2.8} />
                  ) : (
                    <ScanBarcode className="h-4.5 w-4.5" />
                  )}
                </span>
                <div>
                  <h2 className="text-[15px] font-semibold leading-tight">Scan ISBN barcode</h2>
                  <p className="text-[11.5px] text-[var(--dl-ink-3)]">{statusNote}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close scanner"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--dl-ink-3)] transition-colors hover:bg-[var(--dl-surface-2)] hover:text-[var(--dl-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="dl-scroll overflow-y-auto p-4 sm:p-5">
              {!isDetected && (
                <div className="space-y-4">
                  {/* Viewfinder */}
                  <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[22px] bg-[#0b0f1d] shadow-inner">
                    <div
                      id={readerId}
                      className={`h-full w-full overflow-hidden [&_video]:!h-full [&_video]:!w-full [&_video]:!object-cover [&>img]:!hidden ${
                        phase === "camera" ? "opacity-100" : "opacity-0"
                      } transition-opacity duration-300`}
                    />

                    {/* Fetching overlay */}
                    {isFetching && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-white">
                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-500/20 ring-1 ring-sky-400/40">
                          <Loader2 className="h-7 w-7 animate-spin text-sky-400" />
                        </div>
                        <p className="text-[14px] font-semibold">
                          {detectedCode ? `Matched ${detectedCode}` : "Searching Open Library…"}
                        </p>
                        <p className="text-[12px] text-white/65">
                          Fetching title, author, pages, and cover…
                        </p>
                      </div>
                    )}

                    {/* Empty no-camera state */}
                    {phase === "no-camera" && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-white/80">
                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10">
                          <Camera className="h-7 w-7" />
                        </div>
                        <p className="text-[13.5px] font-medium">
                          Upload a photo of the barcode, or search by ISBN / book name below.
                        </p>
                        <button
                          type="button"
                          onClick={() => void startScanner(facing)}
                          className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-[12px] font-semibold text-white transition-colors hover:bg-white/25"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Try camera again
                        </button>
                      </div>
                    )}

                    {/* Subtle dark vignette around reticle */}
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          "radial-gradient(ellipse at center, transparent 46%, rgba(5,8,18,0.56) 100%)",
                      }}
                    />

                    {/* Barcode reticle brackets */}
                    <motion.div
                      animate={{
                        scale: isFetching ? 0.94 : [1, 1.015, 1],
                      }}
                      transition={
                        isFetching
                          ? { duration: 0.35, ease: [0.22, 1, 0.36, 1] }
                          : { duration: 2.6, repeat: Infinity, ease: "easeInOut" }
                      }
                      className="pointer-events-none absolute inset-x-[12%] inset-y-[26%]"
                    >
                      {[
                        "top-0 left-0 border-t-[3.5px] border-l-[3.5px] rounded-tl-2xl",
                        "top-0 right-0 border-t-[3.5px] border-r-[3.5px] rounded-tr-2xl",
                        "bottom-0 left-0 border-b-[3.5px] border-l-[3.5px] rounded-bl-2xl",
                        "bottom-0 right-0 border-b-[3.5px] border-r-[3.5px] rounded-br-2xl",
                      ].map((cls, i) => (
                        <span
                          key={i}
                          className={`absolute h-8 w-8 transition-colors duration-300 ${cls}`}
                          style={{
                            borderColor: bracketColor,
                            boxShadow: isFetching ? "0 0 14px rgba(56,189,248,0.55)" : undefined,
                          }}
                        />
                      ))}

                      {/* Laser sweep line across barcode band */}
                      {phase === "camera" && (
                        <motion.div
                          initial={{ top: "10%" }}
                          animate={{ top: ["10%", "88%", "10%"] }}
                          transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                          className="absolute inset-x-3 h-[2.5px] rounded-full"
                          style={{
                            background:
                              "linear-gradient(90deg, transparent 0%, #38bdf8 20%, #a5b4fc 50%, #38bdf8 80%, transparent 100%)",
                            boxShadow: "0 0 16px 3px rgba(56,189,248,0.65)",
                          }}
                        />
                      )}
                    </motion.div>

                    {/* Bottom viewfinder status tag */}
                    <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
                      <div className="flex items-center gap-2 rounded-full bg-black/60 px-3.5 py-1.5 text-[11.5px] font-semibold text-white backdrop-blur-md">
                        <ScanBarcode className="h-3.5 w-3.5 text-sky-400" />
                        {phase === "camera"
                          ? "Align EAN-13 / ISBN barcode inside the frame"
                          : isFetching
                            ? "Fetching book metadata…"
                            : "Ready for photo or manual lookup"}
                      </div>
                    </div>
                  </div>

                  {error && (
                    <p
                      role="alert"
                      className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-center text-[12.5px] font-medium text-rose-500"
                    >
                      {error}
                    </p>
                  )}

                  {/* Quick manual ISBN / Title lookup */}
                  <form onSubmit={handleManualLookup} className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--dl-ink-3)]" />
                      <input
                        className="dl-input h-9 w-full pl-9 text-[13px]"
                        placeholder="Or enter ISBN / book name…"
                        value={manualQuery}
                        onChange={(e) => setManualQuery(e.target.value)}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!manualQuery.trim() || isFetching}
                      className="dl-btn dl-btn-sm dl-btn-primary h-9 whitespace-nowrap px-4 disabled:opacity-50"
                    >
                      {isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Fetch Details"}
                    </button>
                  </form>

                  {/* Camera controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="dl-btn dl-btn-sm dl-btn-ghost whitespace-nowrap"
                      >
                        <ImagePlus className="h-3.5 w-3.5" />
                        Upload barcode photo
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={handleFilePick}
                      />

                      {phase === "camera" && (
                        <button
                          type="button"
                          onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}
                          title="Switch camera"
                          aria-label="Switch camera"
                          className="flex h-8 w-8 items-center justify-center rounded-full border text-[var(--dl-ink-2)] transition-colors hover:bg-[var(--dl-surface-2)]"
                          style={{ borderColor: "var(--dl-line)" }}
                        >
                          <SwitchCamera className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <span className="text-[11px] font-medium text-[var(--dl-ink-3)]">
                      Free via Open Library & Google Books
                    </span>
                  </div>
                </div>
              )}

              {/* Detected Book Confirmation Card */}
              {isDetected && (
                <motion.form
                  onSubmit={handleConfirm}
                  initial={{ opacity: 0, y: 18, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ type: "spring", stiffness: 320, damping: 24 }}
                  className="space-y-4"
                >
                  <div
                    className="relative flex flex-col items-center gap-4 rounded-2xl border p-4 sm:flex-row sm:items-start"
                    style={{
                      background: "var(--dl-surface-2)",
                      borderColor: "color-mix(in srgb, #10b981 40%, var(--dl-line))",
                    }}
                  >
                    {justLocked && (
                      <motion.span
                        initial={{ opacity: 0.7, scale: 0.92 }}
                        animate={{ opacity: 0, scale: 1.08 }}
                        transition={{ duration: 0.75, ease: "easeOut" }}
                        aria-hidden
                        className="pointer-events-none absolute inset-0 rounded-2xl border-2 border-emerald-400"
                      />
                    )}

                    <motion.div
                      initial={{ rotate: -8, scale: 0.85, opacity: 0 }}
                      animate={{ rotate: -2, scale: 1, opacity: 1 }}
                      transition={{ type: "spring", stiffness: 280, damping: 18, delay: 0.08 }}
                      className="relative shrink-0"
                    >
                      <PreviewCover
                        title={title}
                        author={author}
                        coverUrl={coverUrl}
                        fallbackCoverUrl={fallbackCoverUrl}
                      />
                      <motion.span
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        transition={{ type: "spring", stiffness: 450, damping: 20, delay: 0.2 }}
                        className="absolute -top-2 -right-2 flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500 text-white shadow-md"
                      >
                        <Check className="h-4 w-4" strokeWidth={3} />
                      </motion.span>
                    </motion.div>

                    <div className="w-full min-w-0 flex-1 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-500">
                          <Check className="h-3 w-3" strokeWidth={2.5} />
                          {source === "openlibrary"
                            ? "Matched via Open Library"
                            : source === "google"
                              ? "Matched via Google Books"
                              : "Matched · No cover found"}
                        </span>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--dl-ink-3)]">
                          Book title
                        </label>
                        <input
                          className="dl-input h-9 w-full font-semibold"
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder="Book title"
                          required
                        />
                      </div>

                      <div className="grid grid-cols-[1fr_92px] gap-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--dl-ink-3)]">
                            Author
                          </label>
                          <input
                            className="dl-input h-9 w-full"
                            value={author}
                            onChange={(e) => setAuthor(e.target.value)}
                            placeholder="Author name"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--dl-ink-3)]">
                            Pages
                          </label>
                          <input
                            type="number"
                            min={20}
                            className="dl-input h-9 w-full [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                            value={pages}
                            onChange={(e) => setPages(e.target.value)}
                            placeholder="280"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--dl-ink-3)]">
                          ISBN
                        </label>
                        <input
                          className="dl-input h-8 w-full text-[12.5px] tabular-nums"
                          value={isbn}
                          onChange={(e) => setIsbn(e.target.value)}
                          placeholder="ISBN-13"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Shelf status selector */}
                  {mode === "save" && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold text-[var(--dl-ink-3)]">Add to</span>
                      <div
                        className="flex items-center gap-1 rounded-full p-1"
                        style={{ background: "var(--dl-surface-2)" }}
                      >
                        {(
                          [
                            { id: "want", label: "Up next" },
                            { id: "reading", label: "Reading now" },
                            { id: "read", label: "Read" },
                          ] as const
                        ).map((opt) => {
                          const on = status === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setStatus(opt.id)}
                              className="h-7 rounded-full px-3 text-[11.5px] font-semibold whitespace-nowrap transition-colors"
                              style={{
                                background: on ? "var(--dl-surface)" : "transparent",
                                color: on ? "var(--dl-ink)" : "var(--dl-ink-3)",
                                boxShadow: on ? "0 1px 3px rgba(0,0,0,0.16)" : undefined,
                              }}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleRescan}
                      className="dl-btn dl-btn-sm dl-btn-ghost"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Scan again
                    </button>
                    {mode === "save" && (
                      <button
                        type="button"
                        disabled={!title.trim()}
                        onClick={(e) => commitBook(e.currentTarget, true)}
                        className="dl-btn dl-btn-sm dl-btn-ghost h-9 px-4 whitespace-nowrap disabled:opacity-50"
                      >
                        <ScanBarcode className="h-3.5 w-3.5" />
                        Save & scan next
                      </button>
                    )}
                    <motion.button
                      type="submit"
                      whileHover={{ scale: 1.03 }}
                      whileTap={{ scale: 0.96 }}
                      disabled={!title.trim()}
                      className="dl-btn dl-btn-sm dl-btn-primary h-9 px-5 disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" />
                      {mode === "fill" ? "Use details" : "Add to shelf"}
                    </motion.button>
                  </div>
                </motion.form>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
