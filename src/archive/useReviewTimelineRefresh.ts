import { useEffect, useRef } from "react";
import type { ArchiveFilterState, ArchiveRepositoryContract, ArchiveSearchScope, ArchiveSortDirection } from "./archiveTypes.ts";
import type { useReviewTimelinePages } from "./useReviewTimelinePages.ts";
import type { useReviewTimelineReading } from "./useReviewTimelineReading.ts";
import { collectFreshReviewEventKeys, shouldPauseReviewTimelineAutomation } from "./reviewTimelineNavigation.ts";
import { appendArchiveEventPage } from "./archiveProjection.ts";
import { useArchiveRuntime } from "./archiveRuntime.ts";
import { createArchiveRequestId, recordArchiveDiagnostic } from "./archiveDiagnostics.ts";

const LIVE_REFRESH_PAGE_SIZE = 500;

type RefreshOptions = Pick<ReturnType<typeof useReviewTimelinePages>, "loaded" | "requestGenerationRef" | "recordsRef" | "setRecords" | "reviewEventWatermarkRef" | "reviewAnimationKeysRef" | "setTotalCount" | "setError">
  & Pick<ReturnType<typeof useReviewTimelineReading>, "latestResumeRevision" | "locatingTargetKey" | "pendingTargetEventKey" | "readingReadyRef" | "restorePendingRef" | "locatingTargetKeyRef" | "followingLatestRef" | "programmaticLatestScrollRef">
  & { active: boolean; archiveFilters: ArchiveFilterState; direction: ArchiveSortDirection; ownerId?: string; refreshKey?: unknown; repository: ArchiveRepositoryContract; searchScope: ArchiveSearchScope; sessionId: string };

export function useReviewTimelineRefresh({
  active,
  archiveFilters,
  direction,
  latestResumeRevision,
  loaded,
  locatingTargetKey,
  ownerId,
  pendingTargetEventKey,
  refreshKey,
  repository,
  searchScope,
  sessionId,
  readingReadyRef,
  restorePendingRef,
  locatingTargetKeyRef,
  followingLatestRef,
  programmaticLatestScrollRef,
  requestGenerationRef,
  recordsRef,
  setRecords,
  reviewEventWatermarkRef,
  reviewAnimationKeysRef,
  setTotalCount,
  setError,
}: RefreshOptions) {
  const ownerHistory = searchScope === "owner" && ownerId !== undefined;
  const lastRefreshKeyRef = useRef(refreshKey);
  const lastRefreshResumeRevisionRef = useRef(0);
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runningRef = useRef(false);
  const queuedRef = useRef<(() => void) | null>(null);
  const viewRef = useRef(0);
  const totalRef = useRef<{ generation: number; mutation: number; throughOrdinal: number; count: number } | null>(null);

  const runQueued = () => {
    if (runningRef.current || refreshTimerRef.current !== null) return;
    const queued = queuedRef.current;
    queuedRef.current = null;
    queued?.();
  };

  useEffect(() => () => {
    const timer = refreshTimerRef.current;
    if (timer !== null) clearTimeout(timer);
    refreshTimerRef.current = null;
    viewRef.current += 1;
    queuedRef.current = null;
    totalRef.current = null;
  }, [active, archiveFilters, direction, loaded, locatingTargetKey, ownerHistory, ownerId, pendingTargetEventKey, repository, searchScope, sessionId]);

  useEffect(() => {
    if (Object.is(lastRefreshKeyRef.current, refreshKey) && lastRefreshResumeRevisionRef.current === latestResumeRevision) return;
    if (!active || !loaded || !readingReadyRef.current || shouldPauseReviewTimelineAutomation({
      targetPending: Boolean(pendingTargetEventKey),
      restorePending: restorePendingRef.current,
      locatingTarget: Boolean(locatingTargetKeyRef.current),
    })) return;
    const { archiveRevision, lastWriteSessions } = useArchiveRuntime.getState();
    const unrelated = !ownerHistory && refreshKey === archiveRevision
      && lastRefreshKeyRef.current === archiveRevision - 1
      && lastRefreshResumeRevisionRef.current === latestResumeRevision
      && lastWriteSessions && !lastWriteSessions.includes(sessionId);
    if (!followingLatestRef.current || unrelated) {
      queuedRef.current = null;
      lastRefreshKeyRef.current = refreshKey;
      lastRefreshResumeRevisionRef.current = latestResumeRevision;
      return;
    }
    queuedRef.current = () => {
      if (!followingLatestRef.current) return;
      runningRef.current = true;
      lastRefreshKeyRef.current = refreshKey;
      lastRefreshResumeRevisionRef.current = latestResumeRevision;
      const generation = requestGenerationRef.current;
      const view = viewRef.current;
      const mutation = useArchiveRuntime.getState().archiveMutationRevision;
      const previous = totalRef.current;
      const canReuse = !ownerHistory && !archiveFilters.favoriteOnly && !archiveFilters.keywordConditions?.length
        && previous?.generation === generation && previous.mutation === mutation;
      const requestId = createArchiveRequestId("archive-refresh");
      recordArchiveDiagnostic("request", "archive-query", "started", {
        requestId,
        sessionId,
        stream: "source",
        data: { phase: "incremental-refresh", direction: "desc", searchScope },
      });
      void repository.queryEvents({
        ...(ownerHistory ? { ownerId } : { sessionId }),
        filters: archiveFilters,
        limit: LIVE_REFRESH_PAGE_SIZE,
        direction: "desc",
        includeTotal: true,
        previousTotal: canReuse ? previous : undefined,
      }).then((page) => {
        if (view !== viewRef.current || requestGenerationRef.current !== generation || !followingLatestRef.current) return;
        totalRef.current = page.totalThroughOrdinal !== undefined && page.totalCount !== null
          ? { generation, mutation, throughOrdinal: page.totalThroughOrdinal, count: page.totalCount } : null;
        recordArchiveDiagnostic("success", "archive-query", "completed", {
          requestId,
          sessionId,
          stream: "source",
          count: page.items.length,
          sourceRef: `source:archive-query:${sessionId}:incremental`,
          renderRef: `render:archive-query:${sessionId}`,
          data: { phase: "incremental-refresh", itemCount: page.items.length },
        });
        const currentRecordKeys = new Set(recordsRef.current.map((item) => item.eventKey));
        const hasNewRecords = page.items.some((item) => !currentRecordKeys.has(item.eventKey));
        if (hasNewRecords && followingLatestRef.current) programmaticLatestScrollRef.current = true;
        setRecords((current) => {
          const fresh = collectFreshReviewEventKeys(
            current.map((item) => item.eventKey),
            page.items.map((item) => ({ eventKey: item.eventKey, eventTs: item.eventTs, ordinal: item.ordinal })),
            reviewEventWatermarkRef.current,
          );
          reviewEventWatermarkRef.current = fresh.watermark;
          for (const eventKey of fresh.keys) reviewAnimationKeysRef.current.add(eventKey);
          const known = new Set(current.map((item) => item.eventKey));
          if (page.items.every((item) => known.has(item.eventKey))) return current;
          const next = appendArchiveEventPage(current, page, direction);
          recordsRef.current = next;
          return next;
        });
        if (page.totalCount !== null) setTotalCount(page.totalCount);
      }).catch((refreshError) => {
        if (view !== viewRef.current || requestGenerationRef.current !== generation) return;
        recordArchiveDiagnostic("failure", "archive-query", "failed", {
          requestId,
          sessionId,
          stream: "source",
          data: {
            phase: "incremental-refresh",
            error: refreshError instanceof Error ? refreshError.message : String(refreshError),
          },
        });
        setError(refreshError instanceof Error ? refreshError.message : String(refreshError));
      }).finally(() => {
        runningRef.current = false;
        runQueued();
      });
    };
    // 同一窗口只替换待执行的查询，不推迟第一次刷新的时间。
    if (refreshTimerRef.current !== null) return;
    refreshTimerRef.current = setTimeout(() => {
      refreshTimerRef.current = null;
      runQueued();
    }, 120);
  }, [active, archiveFilters, direction, latestResumeRevision, loaded, locatingTargetKey, ownerHistory, ownerId, pendingTargetEventKey, refreshKey, repository, searchScope, sessionId]);
}
