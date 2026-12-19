"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  BookOpenText,
  Layers,
  LayoutGrid,
  Settings,
} from "lucide-react";
import {
  ACCENT_PRESETS,
  type AccountStage,
  type ActiveTab,
  type CashflowEntry,
  type EntryStatus,
  type EntryType,
  type IslandNotification,
  type TradingAccount,
  type UserProfile,
} from "../../ledger-pro/types/trading";
import { DEMO_ACCOUNTS, DEMO_ENTRIES, DEMO_PROFILE } from "../../ledger-pro/lib/demoData";
import { ErrorBoundary } from "../../ledger-pro/components/ErrorBoundary";
import { DynamicIsland } from "../../ledger-pro/components/DynamicIsland";
import { OverviewView } from "../../ledger-pro/components/OverviewView";
import { AccountsView } from "../../ledger-pro/components/AccountsView";
import { LedgerView } from "../../ledger-pro/components/LedgerView";
import { InsightsView } from "../../ledger-pro/components/InsightsView";
import { SettingsView } from "../../ledger-pro/components/SettingsView";
import { AccountInspectModal, AccountModal, EntryModal } from "../../ledger-pro/components/Modals";
import { useTheme } from "../theme";
import { registerSyncHandler, scheduleCloudPush } from "../../../lib/cloudSync";

export const LEDGER_PRO_PROFILE_KEY = "vaultline_demo_profile_v1";
export const LEDGER_PRO_ACCOUNTS_KEY = "vaultline_demo_accounts_v1";
export const LEDGER_PRO_ENTRIES_KEY = "vaultline_demo_entries_v1";

function loadLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function makeSafeId(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

const LP_TABS: { id: ActiveTab; label: string; Icon: typeof LayoutGrid }[] = [
  { id: "overview", label: "Overview", Icon: LayoutGrid },
  { id: "accounts", label: "Accounts", Icon: Layers },
  { id: "ledger", label: "Ledger", Icon: BookOpenText },
  { id: "insights", label: "Insights", Icon: BarChart3 },
  { id: "settings", label: "Settings", Icon: Settings },
];

function LedgerProWorkspace() {
  const daylineDark = useTheme() === "dark";
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [profile, setProfile] = useState<UserProfile>(() =>
    loadLocal(LEDGER_PRO_PROFILE_KEY, DEMO_PROFILE)
  );
  const [accounts, setAccounts] = useState<TradingAccount[]>(() =>
    loadLocal(LEDGER_PRO_ACCOUNTS_KEY, DEMO_ACCOUNTS)
  );
  const [entries, setEntries] = useState<CashflowEntry[]>(() =>
    loadLocal(LEDGER_PRO_ENTRIES_KEY, DEMO_ENTRIES)
  );

  // Modals
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<TradingAccount | null>(null);
  const [inspectingAccountId, setInspectingAccountId] = useState<string | null>(null);
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<CashflowEntry | null>(null);
  const [entryPresetType, setEntryPresetType] = useState<EntryType>("payout");
  const [entryPresetAccountId, setEntryPresetAccountId] = useState<string | undefined>(undefined);
  const [entryPresetDate, setEntryPresetDate] = useState<string | undefined>(undefined);

  // Local notification toast inside Ledger Pro tab
  const [notification, setNotification] = useState<IslandNotification | null>(null);
  const notifTimerRef = useRef<number | null>(null);

  const pushNotification = useCallback(
    (message: string, tone: IslandNotification["tone"] = "neutral", undoAction?: () => void) => {
      if (notifTimerRef.current) window.clearTimeout(notifTimerRef.current);
      setNotification({ id: String(Date.now()), message, tone, undoAction });
      notifTimerRef.current = window.setTimeout(() => setNotification(null), 4000);
    },
    []
  );

  const skipPushRef = useRef(false);
  const mountedSyncRef = useRef(false);

  // Hydrate Ledger Pro when remote cloud changes arrive from phone/PC
  useEffect(() => {
    registerSyncHandler(LEDGER_PRO_PROFILE_KEY, {
      getSnapshot: () => profile,
      applyRemote: (remote) => {
        if (remote && typeof remote === "object") {
          skipPushRef.current = true;
          setProfile((prev) => ({ ...prev, ...(remote as Partial<UserProfile>) }));
        }
      },
    });
    registerSyncHandler(LEDGER_PRO_ACCOUNTS_KEY, {
      getSnapshot: () => accounts,
      applyRemote: (remote) => {
        if (Array.isArray(remote)) {
          skipPushRef.current = true;
          setAccounts(remote as TradingAccount[]);
        }
      },
    });
    registerSyncHandler(LEDGER_PRO_ENTRIES_KEY, {
      getSnapshot: () => entries,
      applyRemote: (remote) => {
        if (Array.isArray(remote)) {
          skipPushRef.current = true;
          setEntries(remote as CashflowEntry[]);
        }
      },
    });
  }, [profile, accounts, entries]);

  // Persist locally + push changes to Firestore cloud sync
  useEffect(() => {
    try {
      localStorage.setItem(LEDGER_PRO_PROFILE_KEY, JSON.stringify(profile));
      localStorage.setItem(LEDGER_PRO_ACCOUNTS_KEY, JSON.stringify(accounts));
      localStorage.setItem(LEDGER_PRO_ENTRIES_KEY, JSON.stringify(entries));
    } catch {
      // ignore quota errors
    }
    if (!mountedSyncRef.current) {
      mountedSyncRef.current = true;
      return;
    }
    if (skipPushRef.current) {
      skipPushRef.current = false;
      return;
    }
    scheduleCloudPush(LEDGER_PRO_PROFILE_KEY, profile);
    scheduleCloudPush(LEDGER_PRO_ACCOUNTS_KEY, accounts);
    scheduleCloudPush(LEDGER_PRO_ENTRIES_KEY, entries);
  }, [profile, accounts, entries]);

  // Listen for Dayline global "clear all data" event
  useEffect(() => {
    const onCleared = () => {
      setAccounts([]);
      setEntries([]);
    };
    window.addEventListener("dayline:clear-ledger-pro", onCleared);
    return () => window.removeEventListener("dayline:clear-ledger-pro", onCleared);
  }, []);

  const accentObj = ACCENT_PRESETS.find((a) => a.id === profile.accent) ?? ACCENT_PRESETS[0];

  const handleUpdateProfile = useCallback(
    (patch: Partial<Omit<UserProfile, "ownerId">>) => {
      setProfile((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const handleSaveAccount = async (data: Omit<TradingAccount, "id" | "ownerId">) => {
    if (editingAccount) {
      setAccounts((prev) => prev.map((a) => (a.id === editingAccount.id ? { ...a, ...data } : a)));
      pushNotification(`Updated ${data.name}`, "success");
    } else {
      const created: TradingAccount = { ...data, id: makeSafeId("acc"), ownerId: "local" };
      setAccounts((prev) => [created, ...prev]);
      pushNotification(`Added ${data.name} to showcase`, "success");
    }
  };

  const handleDeleteAccount = async (acc: TradingAccount) => {
    setAccounts((prev) => prev.filter((a) => a.id !== acc.id));
    pushNotification(`Removed ${acc.name}`, "warning");
  };

  const handleChangeAccountStage = (acc: TradingAccount, nextStage: AccountStage) => {
    const prevStage = acc.stage;
    setAccounts((prev) => prev.map((a) => (a.id === acc.id ? { ...a, stage: nextStage } : a)));
    pushNotification(`Moved ${acc.name} to ${nextStage}`, "success", () => {
      setAccounts((prev) => prev.map((a) => (a.id === acc.id ? { ...a, stage: prevStage } : a)));
    });
  };

  const handleToggleShowcase = (acc: TradingAccount) => {
    const next = !acc.showInShowcase;
    setAccounts((prev) => prev.map((a) => (a.id === acc.id ? { ...a, showInShowcase: next } : a)));
    pushNotification(next ? `${acc.name} featured in showcase` : `${acc.name} hidden from showcase`);
  };

  const handleSaveEntry = async (data: Omit<CashflowEntry, "id" | "ownerId">) => {
    if (editingEntry) {
      setEntries((prev) => prev.map((e) => (e.id === editingEntry.id ? { ...e, ...data } : e)));
      pushNotification(`Updated ${data.title}`, "success");
    } else {
      const created: CashflowEntry = { ...data, id: makeSafeId("ent"), ownerId: "local" };
      setEntries((prev) => [created, ...prev]);
      pushNotification(
        data.type === "payout" ? `Logged payout: ${data.title}` : `Logged spend: ${data.title}`,
        data.type === "payout" ? "success" : "neutral"
      );
    }
  };

  const handleDeleteEntry = async (entry: CashflowEntry) => {
    setEntries((prev) => prev.filter((e) => e.id !== entry.id));
    pushNotification(`Deleted ${entry.title}`, "warning");
  };

  const handleMoveEntryStatus = (entry: CashflowEntry, nextStatus: EntryStatus) => {
    const prevStatus = entry.status;
    setEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, status: nextStatus } : e)));
    pushNotification(
      nextStatus === "completed" ? `Settled: ${entry.title}` : `Marked pending: ${entry.title}`,
      nextStatus === "completed" ? "success" : "neutral",
      () => {
        setEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, status: prevStatus } : e)));
      }
    );
  };

  const handleToggleEntryStatus = (entry: CashflowEntry) => {
    handleMoveEntryStatus(entry, entry.status === "completed" ? "pending" : "completed");
  };

  const handleExportCsv = () => {
    const header = ["Date", "Type", "Title", "Account", "Firm", "Category", "Status", "Amount", "Notes"];
    const rows = entries.map((e) => [
      e.entryDate,
      e.type,
      `"${e.title.replace(/"/g, '""')}"`,
      `"${e.accountName.replace(/"/g, '""')}"`,
      `"${e.firm.replace(/"/g, '""')}"`,
      `"${e.category.replace(/"/g, '""')}"`,
      e.status,
      e.type === "payout" ? e.amount : -e.amount,
      `"${e.notes.replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ledger-pro-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    pushNotification("Exported ledger CSV", "success");
  };

  const handleCopySummary = (text: string) => {
    if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(text);
    pushNotification("Copied showcase summary to clipboard", "success");
  };

  const handleSeedSampleData = async () => {
    setAccounts(DEMO_ACCOUNTS);
    setEntries(DEMO_ENTRIES);
    pushNotification("Restored sample trading portfolio", "success");
  };

  const handleResetDemoData = () => {
    setProfile(DEMO_PROFILE);
    setAccounts(DEMO_ACCOUNTS);
    setEntries(DEMO_ENTRIES);
    pushNotification("Restored demo trading workspace", "neutral");
  };

  const handleClearAllData = async () => {
    setAccounts([]);
    setEntries([]);
    pushNotification("Cleared all accounts and ledger entries", "warning");
  };

  const inspectingAccount = useMemo(
    () => accounts.find((a) => a.id === inspectingAccountId) ?? null,
    [accounts, inspectingAccountId]
  );

  // Scope CSS variables directly to Ledger Pro so Dayline stays untouched
  const scopeStyle = {
    "--accent": accentObj.hex,
    "--accent-hover": accentObj.hoverHex,
    "--accent-soft": accentObj.softRgba,
    "--accent-ring": accentObj.ringRgba,
  } as React.CSSProperties;

  return (
    <div
      className={`lp-scope wallpaper-canvas wp-${profile.wallpaper || "aurora"} ${daylineDark ? "dark" : ""} relative -mx-1 rounded-[28px] border border-slate-900/10 p-4 sm:mx-0 sm:p-6 dark:border-white/10`}
      data-glass={profile.glassMode}
      data-reduce-transparency={String(profile.reduceTransparency)}
      style={scopeStyle}
    >
      {/* Inline liquid-glass top navigation for Ledger Pro */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-sm font-bold text-white shadow-sm">
            LP
          </div>
          <div>
            <h2 className="font-display text-base leading-none font-bold text-slate-950 dark:text-white">
              Ledger Pro
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              Trading &amp; prop firm cashflow journal
            </p>
          </div>
        </div>

        <nav
          className="glass-rail flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-2xl p-1"
          aria-label="Ledger Pro views"
        >
          {LP_TABS.map(({ id, label, Icon }) => {
            const on = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                  on
                    ? "bg-accent text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-900/5 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Embedded Views */}
      {activeTab === "overview" ? (
        <OverviewView
          profile={profile}
          accounts={accounts}
          entries={entries}
          onOpenNewEntry={(presetType = "payout", presetAccountId) => {
            setEditingEntry(null);
            setEntryPresetType(presetType);
            setEntryPresetAccountId(presetAccountId);
            setEntryPresetDate(undefined);
            setEntryModalOpen(true);
          }}
          onToggleEntryStatus={handleToggleEntryStatus}
          onNavigate={setActiveTab}
          onSelectAccount={(acc) => setInspectingAccountId(acc.id)}
        />
      ) : activeTab === "accounts" ? (
        <AccountsView
          accounts={accounts}
          entries={entries}
          currency={profile.currency}
          onAddAccount={() => {
            setEditingAccount(null);
            setAccountModalOpen(true);
          }}
          onEditAccount={(acc) => {
            setEditingAccount(acc);
            setAccountModalOpen(true);
          }}
          onInspectAccount={(acc) => setInspectingAccountId(acc.id)}
          onChangeStage={handleChangeAccountStage}
          onToggleShowcase={handleToggleShowcase}
          onQuickLogEntry={(type, accId) => {
            setEditingEntry(null);
            setEntryPresetType(type);
            setEntryPresetAccountId(accId);
            setEntryPresetDate(undefined);
            setEntryModalOpen(true);
          }}
          onCopySummary={handleCopySummary}
        />
      ) : activeTab === "ledger" ? (
        <LedgerView
          entries={entries}
          accounts={accounts}
          currency={profile.currency}
          onAddEntry={(presetType = "payout", presetDate) => {
            setEditingEntry(null);
            setEntryPresetType(presetType);
            setEntryPresetAccountId(undefined);
            setEntryPresetDate(presetDate);
            setEntryModalOpen(true);
          }}
          onEditEntry={(entry) => {
            setEditingEntry(entry);
            setEntryPresetDate(undefined);
            setEntryModalOpen(true);
          }}
          onDeleteEntry={(entry) => void handleDeleteEntry(entry)}
          onToggleStatus={handleToggleEntryStatus}
          onMoveEntryStatus={handleMoveEntryStatus}
        />
      ) : activeTab === "insights" ? (
        <InsightsView
          accounts={accounts}
          entries={entries}
          currency={profile.currency}
          onExportCsv={handleExportCsv}
          onEditEntry={(entry) => {
            setEditingEntry(entry);
            setEntryPresetDate(undefined);
            setEntryModalOpen(true);
          }}
          onToggleStatus={handleToggleEntryStatus}
          onAddEntryForDate={(type, dateStr) => {
            setEditingEntry(null);
            setEntryPresetType(type);
            setEntryPresetAccountId(undefined);
            setEntryPresetDate(dateStr);
            setEntryModalOpen(true);
          }}
        />
      ) : (
        <SettingsView
          profile={profile}
          isSignedIn={false}
          onUpdateProfile={handleUpdateProfile}
          onSignIn={() => pushNotification("Using local browser storage — no sign-in needed", "neutral")}
          onSignOut={() => undefined}
          onExportCsv={handleExportCsv}
          onSeedSampleData={handleSeedSampleData}
          onResetDemoData={handleResetDemoData}
          onClearAllData={handleClearAllData}
          hasData={accounts.length > 0 || entries.length > 0}
        />
      )}

      {/* Modals */}
      <AccountModal
        open={accountModalOpen}
        initial={editingAccount}
        onClose={() => setAccountModalOpen(false)}
        onSave={handleSaveAccount}
        onDelete={handleDeleteAccount}
      />
      <EntryModal
        open={entryModalOpen}
        initial={editingEntry}
        presetType={entryPresetType}
        presetAccountId={entryPresetAccountId}
        presetDate={entryPresetDate}
        accounts={accounts}
        onClose={() => setEntryModalOpen(false)}
        onSave={handleSaveEntry}
        onDelete={handleDeleteEntry}
      />
      <AccountInspectModal
        account={inspectingAccount}
        entries={entries}
        currency={profile.currency}
        traderName={profile.displayName}
        onClose={() => setInspectingAccountId(null)}
        onEdit={(acc) => {
          setEditingAccount(acc);
          setAccountModalOpen(true);
        }}
        onToggleShowcase={handleToggleShowcase}
        onQuickLog={(type, accId) => {
          setEditingEntry(null);
          setEntryPresetType(type);
          setEntryPresetAccountId(accId);
          setEntryPresetDate(undefined);
          setEntryModalOpen(true);
        }}
        onCopyText={handleCopySummary}
      />

      <DynamicIsland notification={notification} onDismissNotification={() => setNotification(null)} />
    </div>
  );
}

export default function LedgerProPage({ now: _now }: { now: Date }) {
  return (
    <ErrorBoundary>
      <LedgerProWorkspace />
    </ErrorBoundary>
  );
}
