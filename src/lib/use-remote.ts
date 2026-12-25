"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Lee un dato del servidor al abrir la vista y permite volver a leerlo. */
export function useRemote<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const loader = useRef(load);
  const turn = useRef(0);

  const reload = useCallback(async () => {
    const current = ++turn.current;
    try {
      const next = await loader.current();
      // Una lectura anterior que llega tarde no reemplaza a la nueva.
      if (current !== turn.current) return;
      setData(next);
      setError("");
    } catch (caught) {
      if (current === turn.current) setError(errorMessage(caught));
    }
  }, []);

  useEffect(() => {
    const start = window.setTimeout(() => void reload(), 0);
    return () => window.clearTimeout(start);
  }, [reload]);

  return { data, error, reload };
}

export function errorMessage(caught: unknown) {
  return caught instanceof Error ? caught.message : "No fue posible completar la operación.";
}

/** Una operación a la vez, con su mensaje de error. Devuelve si se completó. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = useCallback(async (task: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await task();
      return true;
    } catch (caught) {
      setError(errorMessage(caught));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run };
}
