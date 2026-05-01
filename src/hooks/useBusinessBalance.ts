import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Computes the business cash/bank position (opening + closing) for a date range.
 *
 * Opening Balance = net cash (debit - credit) on cash/bank accounts BEFORE dateFrom
 * Period Movement = net cash movement during [dateFrom, dateTo]
 * Closing Balance = Opening + Period Movement
 *
 * "Cash/Bank" accounts are detected by account_type = 'asset' AND account_name
 * matching cash, bank, mobile money, till, or petty patterns — falling back to
 * all asset accounts if none match.
 */
export interface BusinessBalance {
  opening: number;
  closing: number;
  movement: number;
  loading: boolean;
}

const isCashAccount = (name: string) => {
  const n = (name || "").toLowerCase();
  return /(cash|bank|mobile money|momo|till|petty|wallet)/.test(n);
};

export function useBusinessBalance(dateFrom: string, dateTo: string): BusinessBalance {
  const [state, setState] = useState<BusinessBalance>({
    opening: 0, closing: 0, movement: 0, loading: true,
  });

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setState((s) => ({ ...s, loading: true }));

      const [openRes, periodRes] = await Promise.all([
        supabase
          .from("journal_lines")
          .select("account_name, account_type, debit, credit")
          .lt("entry_date", dateFrom),
        supabase
          .from("journal_lines")
          .select("account_name, account_type, debit, credit")
          .gte("entry_date", dateFrom)
          .lte("entry_date", dateTo),
      ]);

      const sumCash = (rows: any[] | null) => {
        if (!rows?.length) return 0;
        // Prefer rows that look like cash accounts; if none match, fall back to all assets.
        const cashRows = rows.filter((r) => r.account_type === "asset" && isCashAccount(r.account_name));
        const target = cashRows.length ? cashRows : rows.filter((r) => r.account_type === "asset");
        return target.reduce((s, r) => s + Number(r.debit || 0) - Number(r.credit || 0), 0);
      };

      const opening = sumCash(openRes.data as any[]);
      const movement = sumCash(periodRes.data as any[]);

      if (!cancelled) {
        setState({ opening, movement, closing: opening + movement, loading: false });
      }
    };
    run();
    return () => { cancelled = true; };
  }, [dateFrom, dateTo]);

  return state;
}
