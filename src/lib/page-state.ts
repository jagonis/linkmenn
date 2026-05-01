/**
 * usePersistentState — drop-in useState replacement that mirrors value to localStorage,
 * so users can navigate away (or refresh) and return to find their work intact.
 *
 * Use one stable `key` per logical piece of state. Keys are namespaced under "marvid_state:".
 */
import { useState, useEffect, useRef, Dispatch, SetStateAction } from "react";

const PREFIX = "marvid_state:";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw == null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* quota or serialization issues — silently ignore */
  }
}

export function usePersistentState<T>(
  key: string,
  initial: T | (() => T),
): [T, Dispatch<SetStateAction<T>>, () => void] {
  const [value, setValue] = useState<T>(() => {
    const fallback = typeof initial === "function" ? (initial as () => T)() : initial;
    return read<T>(key, fallback);
  });

  // Debounced write to avoid spamming localStorage
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => write(key, value), 150);
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [key, value]);

  const clear = () => {
    try {
      localStorage.removeItem(PREFIX + key);
    } catch {
      /* ignore */
    }
  };

  return [value, setValue, clear];
}

export function clearPersistentState(key: string) {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    /* ignore */
  }
}
