import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Download, MoreVertical, Share, Smartphone, X } from "lucide-react";
import { usePWAInstall } from "../../hooks/usePWAInstall";

interface Props {
  variant?: "card" | "row" | "button";
  className?: string;
}

export default function PWAInstallButton({ variant = "card", className = "" }: Props) {
  const { isInstalled, isIOS, canPrompt, installing, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  const handleAction = async () => {
    if (isInstalled) return;
    if (canPrompt) {
      const outcome = await install();
      if (outcome === "manual") setGuideOpen(true);
      return;
    }
    setGuideOpen(true);
  };

  if (isInstalled && variant !== "card") {
    return null;
  }

  return (
    <>
      {variant === "card" && (
        <section
          className={`rounded-[24px] border p-5 sm:p-6 ${className}`}
          style={{ background: "var(--dl-surface)", borderColor: "var(--dl-line)" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl overflow-hidden shadow-sm"
                style={{ background: "linear-gradient(135deg, #0f172a, #1e3a8a 55%, #4338ca)" }}
              >
                <img src="/icon.svg" alt="Dayline icon" className="h-full w-full object-cover" />
              </span>
              <div className="min-w-0">
                <h2 className="text-[16px] font-semibold text-[var(--dl-ink)]">
                  {isInstalled ? "App installed" : "Install Dayline on Android"}
                </h2>
                <p className="mt-0.5 text-[13px] leading-relaxed text-[var(--dl-ink-3)]">
                  {isInstalled
                    ? "Running in full-screen standalone mode with offline access."
                    : "Add Dayline to your home screen for a full-screen, app-like experience with quick launch and offline access."}
                </p>
              </div>
            </div>

            {isInstalled ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[12.5px] font-semibold"
                style={{
                  background: "color-mix(in srgb, #10b981 16%, transparent)",
                  color: "#10b981",
                }}
              >
                <CheckCircle2 className="h-4 w-4" />
                Installed
              </span>
            ) : (
              <button
                type="button"
                disabled={installing}
                onClick={() => void handleAction()}
                className="dl-btn dl-btn-primary shrink-0 px-5 text-[13.5px]"
              >
                <Download className="h-4 w-4" />
                {installing ? "Installing…" : canPrompt ? "Install app" : "How to install"}
              </button>
            )}
          </div>
        </section>
      )}

      {variant === "row" && (
        <button
          type="button"
          onClick={() => void handleAction()}
          disabled={installing}
          className={`flex min-h-[52px] w-full items-center gap-3 px-4 py-3 text-left transition-colors active:bg-[var(--dl-surface-2)] ${className}`}
        >
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-white"
            style={{ background: "linear-gradient(135deg, #3451e8, #4338ca)" }}
          >
            <Smartphone className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[14.5px] font-medium text-[var(--dl-ink)]">
              Install Dayline App
            </p>
            <p className="text-[12px] text-[var(--dl-ink-3)]">
              {canPrompt ? "Tap to add to your home screen" : "Add to Android or iPhone home screen"}
            </p>
          </div>
          <span className="shrink-0 text-[12.5px] font-semibold text-[var(--dl-primary)]">
            {canPrompt ? "Install" : "Guide"}
          </span>
        </button>
      )}

      {variant === "button" && (
        <button
          type="button"
          disabled={installing}
          onClick={() => void handleAction()}
          className={`dl-btn dl-btn-primary ${className}`}
        >
          <Download className="h-4 w-4" />
          {installing ? "Installing…" : "Install App"}
        </button>
      )}

      <AnimatePresence>
        {guideOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setGuideOpen(false)}
            className="fixed inset-0 z-[95] flex items-end justify-center bg-black/45 p-0 backdrop-blur-[4px] sm:items-center sm:p-4"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="pwa-install-title"
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 40 }}
              transition={{ type: "spring", stiffness: 360, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[420px] rounded-t-[28px] border p-5 pb-[max(24px,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[28px] sm:p-6"
              style={{
                background: "var(--dl-surface)",
                borderColor: "var(--dl-line)",
                color: "var(--dl-ink)",
              }}
            >
              <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-[var(--dl-line-2)] sm:hidden" />
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src="/pwa-192x192.png"
                    alt="Dayline"
                    className="h-12 w-12 rounded-[14px] shadow-md"
                  />
                  <div>
                    <h3 id="pwa-install-title" className="text-[18px] font-semibold tracking-tight">
                      Install Dayline
                    </h3>
                    <p className="text-[12.5px] text-[var(--dl-ink-3)]">
                      {isIOS ? "iPhone & iPad · Safari" : "Android · Chrome / Edge"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setGuideOpen(false)}
                  aria-label="Close"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--dl-ink-3)] hover:bg-[var(--dl-surface-2)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {isIOS ? (
                <ol className="mt-5 space-y-3 text-[13.5px] text-[var(--dl-ink-2)]">
                  <li className="flex items-center gap-3 rounded-2xl p-3" style={{ background: "var(--dl-surface-2)" }}>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--dl-primary-soft)] text-[var(--dl-primary)]">
                      <Share className="h-4 w-4" />
                    </span>
                    <span>
                      Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
                    </span>
                  </li>
                  <li className="flex items-center gap-3 rounded-2xl p-3" style={{ background: "var(--dl-surface-2)" }}>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--dl-primary-soft)] text-[var(--dl-primary)] text-[14px] font-bold">
                      +
                    </span>
                    <span>
                      Scroll down and tap <strong>Add to Home Screen</strong>.
                    </span>
                  </li>
                  <li className="flex items-center gap-3 rounded-2xl p-3" style={{ background: "var(--dl-surface-2)" }}>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--dl-primary-soft)] text-[var(--dl-primary)] text-[12px] font-bold">
                      3
                    </span>
                    <span>
                      Tap <strong>Add</strong> to launch Dayline full screen.
                    </span>
                  </li>
                </ol>
              ) : (
                <ol className="mt-5 space-y-3 text-[13.5px] text-[var(--dl-ink-2)]">
                  <li className="flex items-center gap-3 rounded-2xl p-3" style={{ background: "var(--dl-surface-2)" }}>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--dl-primary-soft)] text-[var(--dl-primary)]">
                      <MoreVertical className="h-4 w-4" />
                    </span>
                    <span>
                      Tap the <strong>⋮ menu</strong> at the top-right of Chrome.
                    </span>
                  </li>
                  <li className="flex items-center gap-3 rounded-2xl p-3" style={{ background: "var(--dl-surface-2)" }}>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--dl-primary-soft)] text-[var(--dl-primary)]">
                      <Download className="h-4 w-4" />
                    </span>
                    <span>
                      Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                    </span>
                  </li>
                  <li className="flex items-center gap-3 rounded-2xl p-3" style={{ background: "var(--dl-surface-2)" }}>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--dl-primary-soft)] text-[var(--dl-primary)] text-[12px] font-bold">
                      3
                    </span>
                    <span>
                      Confirm <strong>Install</strong> to open Dayline like a native Android app.
                    </span>
                  </li>
                </ol>
              )}

              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="dl-btn dl-btn-primary mt-5 h-11 w-full text-[14px]"
              >
                Got it
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
