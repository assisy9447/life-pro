import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { WifiOff } from "lucide-react";

export default function OfflineIndicator() {
  const [offline, setOffline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );

  useEffect(() => {
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  return (
    <AnimatePresence>
      {offline && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -18, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -18, scale: 0.96 }}
          transition={{ type: "spring", stiffness: 380, damping: 32 }}
          className="pointer-events-none fixed inset-x-0 top-[max(10px,env(safe-area-inset-top))] z-[90] flex justify-center px-4"
        >
          <div
            className="inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-[12.5px] font-medium shadow-lg"
            style={{
              background: "var(--dl-glass-sheet)",
              borderColor: "var(--dl-hairline)",
              color: "var(--dl-ink)",
              backdropFilter: "blur(24px) saturate(180%)",
              WebkitBackdropFilter: "blur(24px) saturate(180%)",
            }}
          >
            <WifiOff className="h-3.5 w-3.5 text-[var(--dl-amber)]" />
            <span>Offline · changes save locally until reconnected</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
