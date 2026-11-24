import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './client';

export interface Remote<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  /** true quando a última tentativa falhou mas ainda exibimos dados anteriores */
  stale: boolean;
  reload: () => void;
}

/**
 * Busca `path` e, se `intervalMs` > 0, faz polling. Mantém o último dado válido
 * quando uma chamada falha (para a demo nunca "piscar" vazia).
 */
export function usePoll<T>(path: string | null, intervalMs = 0): Remote<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(!!path);
  const [tick, setTick] = useState(0);
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    if (!path) {
      setLoading(false);
      return;
    }
    if (lastPath.current !== path) {
      setData(null);
      setLoading(true);
      setError(null);
      lastPath.current = path;
    }
    let alive = true;
    let timer: number | undefined;
    let ctrl: AbortController | null = null;

    const run = async () => {
      ctrl = new AbortController();
      try {
        const d = await api.get<T>(path, ctrl.signal);
        if (!alive) return;
        setData(d);
        setError(null);
      } catch (e) {
        if (!alive || (e as Error).name === 'AbortError') return;
        const msg = e instanceof ApiError ? e.message : 'Falha ao carregar dados';
        setError(msg);
      } finally {
        if (alive) {
          setLoading(false);
          if (intervalMs > 0) timer = window.setTimeout(run, intervalMs);
        }
      }
    };
    run();
    return () => {
      alive = false;
      ctrl?.abort();
      if (timer) window.clearTimeout(timer);
    };
  }, [path, intervalMs, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, stale: !!error && !!data, reload };
}
