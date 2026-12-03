import { useCallback, useEffect, useState } from "react";
import { Camera, Loader2, Trash2 } from "lucide-react";
import { uz } from "../i18n/uz";
import { deleteAllScans, deleteScan, getScans } from "../lib/api";
import type { Scan } from "../types";
import { Button, Card, PageTitle } from "./ui";
import { HistoryRow } from "./HistoryRow";
import { ConfirmDialog } from "./ConfirmDialog";
import { ScanDetailSheet } from "./ScanDetailSheet";

const PAGE_SIZE = 10;

type Pending = { kind: "one"; id: string } | { kind: "all" };

export function HistoryScreen({
  reloadKey,
  onStartScan,
}: {
  reloadKey: number;
  onStartScan: () => void;
}) {
  const [scans, setScans] = useState<Scan[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await getScans(null, PAGE_SIZE);
      setScans(page.scans);
      setCursor(page.cursor);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : uz.errorHistoryFailed);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await getScans(cursor, PAGE_SIZE);
      setScans((current) => [...current, ...page.scans]);
      setCursor(page.cursor);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : uz.errorHistoryFailed);
    } finally {
      setLoadingMore(false);
    }
  };

  const confirmPending = async () => {
    if (!pending) return;
    const target = pending;
    setPending(null);
    try {
      if (target.kind === "all") {
        await deleteAllScans();
        setScans([]);
        setCursor(null);
      } else {
        await deleteScan(target.id);
        setScans((current) => current.filter((scan) => scan.id !== target.id));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : uz.errorDeleteFailed);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2
          className="h-8 w-8 animate-spin text-leaf-600"
          aria-label={uz.loading}
        />
      </div>
    );
  }

  if (!scans.length) {
    return (
      <div className="space-y-3">
        <PageTitle>{uz.historyTitle}</PageTitle>
        <Card className="flex flex-col items-center gap-4 py-12 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-leaf-100 dark:bg-leaf-500/15">
            <Camera
              className="h-8 w-8 text-leaf-600 dark:text-leaf-300"
              aria-hidden="true"
            />
          </span>
          <div>
            <h2 className="text-xl font-bold text-ink-900 dark:text-white">
              {uz.historyEmptyTitle}
            </h2>
            <p className="mt-1 text-base text-ink-500 dark:text-ink-400">
              {uz.historyEmptyMessage}
            </p>
          </div>
          <Button onClick={onStartScan} icon={<Camera className="h-5 w-5" />}>
            {uz.historyEmptyAction}
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <PageTitle sub={`${scans.length}${cursor ? "+" : ""} ${uz.historyCount}`}>
        {uz.historyTitle}
      </PageTitle>
      {error && (
        <p className="rounded-2xl bg-tomato-50 p-4 text-base text-tomato-700 dark:bg-tomato-500/10 dark:text-tomato-300">
          {error}
        </p>
      )}

      <ul aria-label={uz.historyTitle} className="space-y-3">
        {scans.map((scan) => (
          <li key={scan.id}>
            <HistoryRow
              scan={scan}
              onOpen={() => setOpenId(scan.id)}
              onDelete={() => setPending({ kind: "one", id: scan.id })}
            />
          </li>
        ))}
      </ul>

      {cursor && (
        <Button
          variant="secondary"
          block
          onClick={() => void loadMore()}
          disabled={loadingMore}
        >
          {loadingMore ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          ) : (
            uz.historyLoadMore
          )}
        </Button>
      )}

      <Button
        variant="ghost"
        block
        icon={<Trash2 className="h-5 w-5" />}
        onClick={() => setPending({ kind: "all" })}
      >
        {uz.historyClearAll}
      </Button>

      {openId && (
        <ScanDetailSheet scanId={openId} onClose={() => setOpenId(null)} />
      )}

      {pending && (
        <ConfirmDialog
          title={
            pending.kind === "all"
              ? uz.confirmClearTitle
              : uz.confirmDeleteTitle
          }
          message={
            pending.kind === "all"
              ? uz.confirmClearMessage
              : uz.confirmDeleteMessage
          }
          confirmLabel={uz.confirmDelete}
          cancelLabel={uz.confirmCancel}
          onConfirm={() => void confirmPending()}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  );
}
