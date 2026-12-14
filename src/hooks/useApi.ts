import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "../api/errors";

export interface ApiState<T> {
  data: T | undefined;
  error: string | null;
  /** Primera carga (sin datos todavía). */
  loading: boolean;
  /** Recarga con datos ya en pantalla (pull to refresh). */
  refreshing: boolean;
  reload(opts?: { silent?: boolean }): Promise<void>;
  setData(update: (prev: T | undefined) => T | undefined): void;
}

/** Carga datos de la API con estados de carga, error y recarga. */
export function useApi<T>(
  load: () => Promise<T>,
  deps: readonly unknown[],
): ApiState<T> {
  const [data, setDataState] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const loadRef = useRef(load);
  loadRef.current = load;
  const generation = useRef(0);

  const run = useCallback(async (mode: "initial" | "refresh" | "silent") => {
    const gen = ++generation.current;
    if (mode === "initial") setLoading(true);
    if (mode === "refresh") setRefreshing(true);
    try {
      const result = await loadRef.current();
      if (gen !== generation.current) return;
      setDataState(result);
      setError(null);
    } catch (e) {
      if (gen !== generation.current) return;
      setError(errorMessage(e));
    } finally {
      if (gen === generation.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(
    () => {
      void run("initial");
    },
    // biome-ignore lint/correctness/useExhaustiveDependencies: las dependencias las da quien llama.
    deps,
  );

  const reload = useCallback(
    (opts?: { silent?: boolean }) => run(opts?.silent ? "silent" : "refresh"),
    [run],
  );
  const setData = useCallback(
    (update: (prev: T | undefined) => T | undefined) => setDataState(update),
    [],
  );

  return {
    data,
    error,
    loading: loading && data === undefined,
    refreshing,
    reload,
    setData,
  };
}

export interface PagedState<T>
  extends ApiState<{ items: T[]; nextCursor: string | null }> {
  items: T[];
  loadingMore: boolean;
  loadMore(): Promise<void>;
}

/** Lista paginada por cursor (`{ items, nextCursor }`). */
export function usePaged<T>(
  loadPage: (
    cursor: string | undefined,
  ) => Promise<{ items: T[]; nextCursor: string | null }>,
  deps: readonly unknown[],
): PagedState<T> {
  const first = useApi(() => loadPage(undefined), deps);
  const [loadingMore, setLoadingMore] = useState(false);
  const pageRef = useRef(loadPage);
  pageRef.current = loadPage;

  const loadMore = async () => {
    const cursor = first.data?.nextCursor;
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await pageRef.current(cursor);
      first.setData((prev) =>
        prev
          ? {
              items: [...prev.items, ...next.items],
              nextCursor: next.nextCursor,
            }
          : next,
      );
    } catch {
      // Se reintenta al volver a llegar al final.
    } finally {
      setLoadingMore(false);
    }
  };

  return { ...first, items: first.data?.items ?? [], loadingMore, loadMore };
}

/** Re-renderiza cada `ms` (cuentas regresivas). */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
