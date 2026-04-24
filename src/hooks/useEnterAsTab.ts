import { useEffect } from "react";

/**
 * Tally-style: Enter moves to the next focusable field within the same form.
 * Shift+Enter moves to previous. Ctrl/Cmd+Enter submits the form.
 * Skips textareas (Enter = newline), buttons of type=submit (Enter = submit),
 * and fields with data-enter="default" (lets native Enter behavior pass through).
 */
export const useEnterAsTab = (enabled = true) => {
  useEffect(() => {
    if (!enabled) return;

    const getFocusable = (form: HTMLFormElement): HTMLElement[] => {
      const sel =
        'input:not([type=hidden]):not([disabled]):not([readonly]),' +
        'select:not([disabled]),textarea:not([disabled]),' +
        'button:not([disabled]),[tabindex]:not([tabindex="-1"]),' +
        '[role="combobox"]:not([disabled])';
      return Array.from(form.querySelectorAll<HTMLElement>(sel))
        .filter(el => el.offsetParent !== null || el.getClientRects().length > 0);
    };

    const handler = (e: KeyboardEvent) => {
      if (e.key !== "Enter") return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      // Allow textareas to insert newlines
      if (target.tagName === "TEXTAREA") return;
      // Let "default" opt-out fields keep native behavior
      if (target.dataset?.enter === "default") return;
      // Ctrl/Cmd+Enter → submit
      const form = target.closest("form") as HTMLFormElement | null;
      if (!form) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        form.requestSubmit();
        return;
      }
      // Buttons inside the form: let them activate
      if (target.tagName === "BUTTON") return;

      const fields = getFocusable(form);
      const idx = fields.indexOf(target);
      if (idx === -1) return;

      e.preventDefault();
      const next = e.shiftKey ? fields[idx - 1] : fields[idx + 1];
      if (next) {
        next.focus();
        if (next.tagName === "INPUT") {
          const inp = next as HTMLInputElement;
          if (inp.type === "text" || inp.type === "number" || inp.type === "search") inp.select();
        }
      } else {
        // Last field: submit
        form.requestSubmit();
      }
    };

    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [enabled]);
};
