import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { ugx, VAT_RATE } from "@/lib/format";
import MedicineSearchPalette from "@/components/admin/MedicineSearchPalette";
import { Button } from "@/components/ui/button";
import { Trash2, Search, Printer, Loader2 } from "lucide-react";

/** Tally-style inline POS — full-grid line entry, sidebar totals, single-screen payment. */

interface UnitPriceEntry {
  unit: string;
  price: number;
  pieces?: number; // pieces in this unit (e.g. 1 pack = 30)
}

interface MedLite {
  id: string;
  name: string;
  generic_name: string | null;
  brand: string | null;
  barcode: string | null;
  price: number;
  wholesale_price: number | null;
  stock: number | null;
  unit: string | null;
  unit_description: string | null;
  pieces_per_unit: number | null;
  unit_prices: UnitPriceEntry[] | null;
  vat_applicable: boolean | null;
}

interface BatchLite {
  id: string;
  batch_number: string | null;
  expiry_date: string | null;
  qty_remaining: number;
}

interface Line {
  uid: string;
  medicine: MedLite | null;
  query: string;
  batch_id: string | null;
  batches: BatchLite[];
  qty: number;
  unit: string;
  rate: number;
  discount_pct: number;
  vat: boolean;
  rate_custom: boolean; // true when user manually overrode the rate
}

const blankLine = (): Line => ({
  uid: crypto.randomUUID(),
  medicine: null,
  query: "",
  batch_id: null,
  batches: [],
  qty: 1,
  unit: "pc",
  rate: 0,
  discount_pct: 0,
  vat: true,
  rate_custom: false,
});

const lineNet = (l: Line) => Math.max(0, l.qty * l.rate * (1 - l.discount_pct / 100));
const lineVat = (l: Line) => (l.vat ? lineNet(l) * (VAT_RATE / 100) : 0);
const lineTotal = (l: Line) => lineNet(l) + lineVat(l);

/** Build the unit options for a medicine: base unit + any unit_prices entries. */
const getUnitOptions = (m: MedLite | null): UnitPriceEntry[] => {
  if (!m) return [];
  const base: UnitPriceEntry = { unit: m.unit ?? "pc", price: Number(m.price) || 0, pieces: 1 };
  const extras = Array.isArray(m.unit_prices) ? m.unit_prices.filter((u) => u && u.unit) : [];
  // dedupe by unit name (base wins)
  const seen = new Set([base.unit.toLowerCase()]);
  const out = [base];
  for (const e of extras) {
    const key = e.unit.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ unit: e.unit, price: Number(e.price) || 0, pieces: Number(e.pieces) || undefined });
  }
  return out;
};

/** Human-readable breakdown e.g. "1 pack = 3 strips = 30 tabs". */
const getBreakdown = (m: MedLite | null): string | null => {
  if (!m) return null;
  if (m.unit_description && m.unit_description.trim()) return m.unit_description.trim();
  const opts = getUnitOptions(m).filter((o) => o.pieces && o.pieces > 1);
  if (opts.length === 0 && (m.pieces_per_unit ?? 1) <= 1) return null;
  const base = m.unit ?? "pc";
  const parts = opts
    .sort((a, b) => (b.pieces ?? 1) - (a.pieces ?? 1))
    .map((o) => `1 ${o.unit} = ${o.pieces} ${base}`);
  if (parts.length === 0 && m.pieces_per_unit && m.pieces_per_unit > 1) {
    parts.push(`1 ${base} = ${m.pieces_per_unit} pcs`);
  }
  return parts.join(" · ");
};

const POSInlinePage = () => {
  const [lines, setLines] = useState<Line[]>([blankLine()]);
  const [paletteOpenFor, setPaletteOpenFor] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<Record<string, MedLite[]>>({});
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "credit" | "mobile">("cash");
  const [tendered, setTendered] = useState<number>(0);
  const [customerName, setCustomerName] = useState("Walk-in Customer");
  const [posting, setPosting] = useState(false);
  const firstQtyRef = useRef<HTMLInputElement>(null);
  const debounceMap = useRef<Record<string, number>>({});

  // Totals
  const totals = useMemo(() => {
    let subtotal = 0, vat = 0, discount = 0;
    for (const l of lines) {
      const gross = l.qty * l.rate;
      const disc = gross * (l.discount_pct / 100);
      discount += disc;
      subtotal += gross - disc;
      vat += lineVat(l);
    }
    return { subtotal, vat, discount, grand: subtotal + vat };
  }, [lines]);

  const change = Math.max(0, tendered - totals.grand);

  // Ensure last line is always blank (auto-append)
  useEffect(() => {
    const last = lines[lines.length - 1];
    if (last && last.medicine) setLines((ls) => [...ls, blankLine()]);
  }, [lines]);

  const updateLine = (uid: string, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.uid === uid ? { ...l, ...patch } : l)));

  const removeLine = (uid: string) =>
    setLines((ls) => {
      const next = ls.filter((l) => l.uid !== uid);
      return next.length === 0 ? [blankLine()] : next;
    });

  // Inline medicine search per row
  const searchMeds = useCallback((uid: string, q: string) => {
    if (debounceMap.current[uid]) window.clearTimeout(debounceMap.current[uid]);
    if (!q.trim()) { setSearchResults((r) => ({ ...r, [uid]: [] })); return; }
    debounceMap.current[uid] = window.setTimeout(async () => {
      const { data } = await supabase
        .from("medicines")
        .select("id,name,generic_name,brand,barcode,price,wholesale_price,stock,unit,unit_description,pieces_per_unit,unit_prices,vat_applicable")
        .eq("is_active", true)
        .or(`name.ilike.%${q}%,generic_name.ilike.%${q}%,brand.ilike.%${q}%,barcode.ilike.%${q}%`)
        .limit(8);
      setSearchResults((r) => ({ ...r, [uid]: (data as unknown as MedLite[]) ?? [] }));
    }, 150);
  }, []);

  const pickMedicine = async (uid: string, m: MedLite) => {
    // load batches FEFO
    const { data: batches } = await supabase
      .from("medicine_batches")
      .select("id,batch_number,expiry_date,qty_remaining")
      .eq("medicine_id", m.id)
      .gt("qty_remaining", 0)
      .order("expiry_date", { ascending: true, nullsFirst: false });
    const bs = (batches as BatchLite[]) ?? [];
    updateLine(uid, {
      medicine: m,
      query: m.name,
      rate: Number(m.price) || 0,
      unit: m.unit ?? "pc",
      vat: m.vat_applicable ?? true,
      batches: bs,
      batch_id: bs[0]?.id ?? null,
      rate_custom: false,
    });
    setSearchResults((r) => ({ ...r, [uid]: [] }));
  };

  /** Switch unit on a line — auto-applies that unit's price unless user has set a custom rate. */
  const changeUnit = (uid: string, unit: string) => {
    setLines((ls) => ls.map((l) => {
      if (l.uid !== uid || !l.medicine) return l;
      const opt = getUnitOptions(l.medicine).find((o) => o.unit === unit);
      const newRate = opt && !l.rate_custom ? opt.price : l.rate;
      return { ...l, unit, rate: newRate };
    }));
  };

  // Ctrl+Enter posts the sale
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        void postSale();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, paymentMethod, tendered, customerName]);

  const resetForm = () => {
    setLines([blankLine()]);
    setTendered(0);
    setCustomerName("Walk-in Customer");
    setPaymentMethod("cash");
    setTimeout(() => {
      const first = document.querySelector<HTMLInputElement>("input[data-pos-search='1']");
      first?.focus();
    }, 50);
  };

  const postSale = async () => {
    const valid = lines.filter((l) => l.medicine && l.qty > 0 && l.rate > 0);
    if (valid.length === 0) { toast.error("Add at least one item"); return; }
    if (paymentMethod === "cash" && tendered < totals.grand) {
      toast.error("Tendered amount is less than grand total");
      return;
    }
    // Helper: pieces-per-selected-unit for a line
    const piecesFor = (l: Line): number => {
      if (!l.medicine) return 1;
      const opt = getUnitOptions(l.medicine).find((o) => o.unit === l.unit);
      const p = opt?.pieces ?? (l.unit === (l.medicine.unit ?? "pc") ? 1 : (l.medicine.pieces_per_unit ?? 1));
      return Math.max(1, Number(p) || 1);
    };

    // Pre-flight: verify each medicine has enough batched stock (in PIECES, since FEFO deducts pieces)
    const medIds = Array.from(new Set(valid.map((l) => l.medicine!.id)));
    const { data: batchRows, error: batchErr } = await supabase
      .from("medicine_batches")
      .select("medicine_id,qty_remaining")
      .in("medicine_id", medIds)
      .gt("qty_remaining", 0);
    if (batchErr) { toast.error(batchErr.message); return; }
    const stockByMed: Record<string, number> = {};
    for (const b of batchRows ?? []) {
      stockByMed[b.medicine_id as string] = (stockByMed[b.medicine_id as string] ?? 0) + (b.qty_remaining ?? 0);
    }
    const needed: Record<string, number> = {};
    for (const l of valid) {
      const piecesNeeded = l.qty * piecesFor(l);
      needed[l.medicine!.id] = (needed[l.medicine!.id] ?? 0) + piecesNeeded;
    }
    const shortages = Object.entries(needed)
      .filter(([id, qty]) => (stockByMed[id] ?? 0) < qty)
      .map(([id, qty]) => {
        const name = valid.find((l) => l.medicine!.id === id)?.medicine?.name ?? "item";
        return `${name}: need ${qty} pcs, have ${stockByMed[id] ?? 0}`;
      });
    if (shortages.length > 0) {
      toast.error("Insufficient batched stock — record a GRN first.\n" + shortages.join("\n"));
      return;
    }
    setPosting(true);
    try {
      // Ensure customer record (walk-in or named)
      let customerId: string | null = null;
      const { data: existing } = await supabase
        .from("customer_credits")
        .select("id")
        .eq("customer_name", customerName)
        .maybeSingle();
      if (existing?.id) customerId = existing.id;
      else {
        const { data: created } = await supabase
          .from("customer_credits")
          .insert({ customer_name: customerName })
          .select("id")
          .single();
        customerId = created?.id ?? null;
      }

      // Send qty in PIECES & rate per piece — revenue (qty*rate) stays the same as displayed.
      const sale_lines = valid.map((l) => {
        const pieces = piecesFor(l);
        const totalPieces = l.qty * pieces;
        const ratePerPiece = pieces > 0 ? l.rate / pieces : l.rate;
        return {
          medicine_id: l.medicine!.id,
          qty: totalPieces,
          rate: ratePerPiece,
          discount: l.qty * l.rate * (l.discount_pct / 100),
        };
      });


      const { data, error } = await supabase.rpc("post_sale_voucher", {
        p_sale_lines: sale_lines,
        p_customer_id: customerId!,
        p_payment_method: paymentMethod,
      });
      if (error) throw error;
      toast.success(`Sale posted · Voucher ${String(data).slice(0, 8)}`);
      window.print();
      resetForm();
    } catch (e: unknown) {
      const err = e as { message?: string; details?: string; hint?: string };
      const msg = err?.message || err?.details || err?.hint || "Failed to post sale";
      toast.error(msg);
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="flex flex-col lg:flex-row gap-3 lg:gap-4 lg:h-[calc(100vh-9rem)] min-h-0">
      {/* Main grid */}
      <div className="flex-1 flex flex-col bg-card border border-border rounded-md overflow-hidden min-w-0">
        {/* Header bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-3 sm:px-4 py-2 border-b border-border bg-muted/30">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-muted-foreground shrink-0">Customer</span>
            <input
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="bg-transparent border-b border-border px-1 py-0.5 text-sm font-medium focus:outline-none focus:border-primary flex-1 sm:flex-none sm:min-w-[180px] min-w-0"
            />
          </div>
          <div className="hidden md:block text-xs text-muted-foreground">
            <kbd className="px-1.5 py-0.5 bg-background border border-border rounded font-mono text-[10px]">F3</kbd> search ·{" "}
            <kbd className="px-1.5 py-0.5 bg-background border border-border rounded font-mono text-[10px]">Ctrl+Enter</kbd> post
          </div>
        </div>

        {/* Desktop / tablet table (md+) */}
        <div className="hidden md:block flex-1 overflow-auto">
          <table className="w-full text-sm border-collapse">
            <thead className="sticky top-0 bg-muted text-xs uppercase tracking-wider">
              <tr>
                <th className="w-10 px-2 py-2 text-left font-semibold border-b border-border">#</th>
                <th className="px-2 py-2 text-left font-semibold border-b border-border min-w-[260px]">Medicine</th>
                <th className="w-32 px-2 py-2 text-left font-semibold border-b border-border">Batch</th>
                <th className="w-20 px-2 py-2 text-right font-semibold border-b border-border">Qty</th>
                <th className="w-16 px-2 py-2 text-left font-semibold border-b border-border">Unit</th>
                <th className="w-28 px-2 py-2 text-right font-semibold border-b border-border">Rate</th>
                <th className="w-20 px-2 py-2 text-right font-semibold border-b border-border">Disc%</th>
                <th className="w-16 px-2 py-2 text-center font-semibold border-b border-border">Tax</th>
                <th className="w-32 px-2 py-2 text-right font-semibold border-b border-border">Amount</th>
                <th className="w-10 border-b border-border" />
              </tr>
            </thead>
            <tbody>
              {lines.map((l, idx) => {
                const results = searchResults[l.uid] ?? [];
                const isLast = idx === lines.length - 1;
                return (
                  <tr key={l.uid} className="border-b border-border/40 hover:bg-muted/20">
                    <td className="px-2 py-1.5 text-muted-foreground text-xs">{l.medicine ? idx + 1 : "·"}</td>
                    <td className="px-2 py-1.5 relative">
                      <input
                        data-pos-search={idx === 0 ? "1" : undefined}
                        value={l.query}
                        placeholder={isLast ? "Type medicine name, brand or barcode…" : ""}
                        onChange={(e) => {
                          updateLine(l.uid, { query: e.target.value, medicine: e.target.value === "" ? null : l.medicine });
                          searchMeds(l.uid, e.target.value);
                        }}
                        className="w-full bg-transparent outline-none text-sm py-0.5"
                      />
                      {l.medicine && getBreakdown(l.medicine) && (
                        <div className="text-[10px] text-muted-foreground mt-0.5 truncate">
                          📦 {getBreakdown(l.medicine)}
                        </div>
                      )}
                      {results.length > 0 && (
                        <div className="absolute z-30 left-0 right-0 top-full mt-0.5 bg-popover border border-border rounded shadow-lg max-h-72 overflow-auto">
                          {results.map((m) => (
                            <button
                              key={m.id}
                              onClick={() => pickMedicine(l.uid, m)}
                              className="w-full text-left px-3 py-1.5 hover:bg-accent text-sm flex justify-between gap-2 border-b border-border/40 last:border-b-0"
                            >
                              <span className="truncate">
                                <span className="font-medium">{m.name}</span>
                                <span className="text-muted-foreground text-xs ml-1">{m.generic_name ?? ""}</span>
                              </span>
                              <span className="text-xs text-muted-foreground shrink-0">stk {m.stock ?? 0} · {ugx(m.price)}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      {l.batches.length > 0 ? (
                        <select
                          value={l.batch_id ?? ""}
                          onChange={(e) => updateLine(l.uid, { batch_id: e.target.value })}
                          className="w-full bg-transparent outline-none text-xs border-b border-transparent focus:border-primary"
                        >
                          {l.batches.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.batch_number ?? "—"} · exp {b.expiry_date ?? "—"} · {b.qty_remaining}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="number"
                        min={0}
                        value={l.qty || ""}
                        onChange={(e) => updateLine(l.uid, { qty: Math.max(0, parseInt(e.target.value) || 0) })}
                        className="w-full bg-transparent outline-none text-right text-sm tabular-nums"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      {l.medicine && getUnitOptions(l.medicine).length > 1 ? (
                        <select
                          value={l.unit}
                          onChange={(e) => changeUnit(l.uid, e.target.value)}
                          className="w-full bg-transparent outline-none text-xs border-b border-transparent focus:border-primary"
                          title="Switch unit — auto-applies that unit's price"
                        >
                          {getUnitOptions(l.medicine).map((o) => (
                            <option key={o.unit} value={o.unit}>
                              {o.unit}{o.pieces && o.pieces > 1 ? ` (${o.pieces})` : ""}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs text-muted-foreground">{l.unit}</span>
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="number"
                        min={0}
                        value={l.rate || ""}
                        onChange={(e) => updateLine(l.uid, { rate: Math.max(0, parseFloat(e.target.value) || 0), rate_custom: true })}
                        title={l.rate_custom ? "Custom price (overridden)" : "Default price — type to override"}
                        className={`w-full bg-transparent outline-none text-right text-sm tabular-nums ${l.rate_custom ? "text-primary font-semibold" : ""}`}
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={l.discount_pct || ""}
                        onChange={(e) => updateLine(l.uid, { discount_pct: Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)) })}
                        className="w-full bg-transparent outline-none text-right text-sm tabular-nums"
                      />
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <input
                        type="checkbox"
                        checked={l.vat}
                        onChange={(e) => updateLine(l.uid, { vat: e.target.checked })}
                        className="cursor-pointer"
                      />
                    </td>
                    <td className="px-2 py-1.5 text-right text-sm font-semibold tabular-nums">
                      {l.medicine ? ugx(lineTotal(l)) : "—"}
                    </td>
                    <td className="px-2 py-1.5">
                      {l.medicine && (
                        <button onClick={() => removeLine(l.uid)} className="text-muted-foreground hover:text-destructive">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile card list (<md) */}
        <div className="md:hidden flex-1 overflow-auto divide-y divide-border">
          {lines.map((l, idx) => {
            const results = searchResults[l.uid] ?? [];
            const isLast = idx === lines.length - 1;
            return (
              <div key={l.uid} className="p-3 space-y-2">
                <div className="flex items-start gap-2">
                  <span className="text-[11px] text-muted-foreground font-mono mt-1.5 w-5 shrink-0">{l.medicine ? idx + 1 : "·"}</span>
                  <div className="flex-1 relative min-w-0">
                    <input
                      data-pos-search={idx === 0 ? "1" : undefined}
                      value={l.query}
                      placeholder={isLast ? "Search medicine, brand or barcode…" : ""}
                      onChange={(e) => {
                        updateLine(l.uid, { query: e.target.value, medicine: e.target.value === "" ? null : l.medicine });
                        searchMeds(l.uid, e.target.value);
                      }}
                      className="w-full bg-background border border-border rounded px-2 py-2 text-sm outline-none focus:border-primary"
                    />
                    {results.length > 0 && (
                      <div className="absolute z-30 left-0 right-0 top-full mt-0.5 bg-popover border border-border rounded shadow-lg max-h-72 overflow-auto">
                        {results.map((m) => (
                          <button
                            key={m.id}
                            onClick={() => pickMedicine(l.uid, m)}
                            className="w-full text-left px-3 py-2 hover:bg-accent text-sm border-b border-border/40 last:border-b-0"
                          >
                            <div className="font-medium truncate">{m.name}</div>
                            <div className="text-[11px] text-muted-foreground flex justify-between">
                              <span className="truncate">{m.generic_name ?? ""}</span>
                              <span className="shrink-0 ml-2">stk {m.stock ?? 0} · {ugx(m.price)}</span>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {l.medicine && (
                    <button onClick={() => removeLine(l.uid)} className="text-muted-foreground hover:text-destructive p-1.5 shrink-0">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {l.medicine && (
                  <>
                    {getBreakdown(l.medicine) && (
                      <div className="text-[11px] text-muted-foreground bg-muted/40 rounded px-2 py-1">
                        📦 {getBreakdown(l.medicine)}
                      </div>
                    )}
                    {l.batches.length > 0 && (
                      <select
                        value={l.batch_id ?? ""}
                        onChange={(e) => updateLine(l.uid, { batch_id: e.target.value })}
                        className="w-full bg-background border border-border rounded px-2 py-1.5 text-xs"
                      >
                        {l.batches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.batch_number ?? "—"} · exp {b.expiry_date ?? "—"} · {b.qty_remaining}
                          </option>
                        ))}
                      </select>
                    )}
                    <div className="grid grid-cols-4 gap-2">
                      <label className="block">
                        <span className="text-[10px] uppercase text-muted-foreground">Qty</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          value={l.qty || ""}
                          onChange={(e) => updateLine(l.uid, { qty: Math.max(0, parseInt(e.target.value) || 0) })}
                          className="w-full bg-background border border-border rounded px-2 py-1.5 text-right text-sm tabular-nums"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] uppercase text-muted-foreground">Unit</span>
                        {getUnitOptions(l.medicine).length > 1 ? (
                          <select
                            value={l.unit}
                            onChange={(e) => changeUnit(l.uid, e.target.value)}
                            className="w-full bg-background border border-border rounded px-1 py-1.5 text-xs"
                          >
                            {getUnitOptions(l.medicine).map((o) => (
                              <option key={o.unit} value={o.unit}>
                                {o.unit}{o.pieces && o.pieces > 1 ? ` ×${o.pieces}` : ""}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="w-full bg-background border border-border rounded px-2 py-1.5 text-xs text-muted-foreground text-center">{l.unit}</div>
                        )}
                      </label>
                      <label className="block">
                        <span className="text-[10px] uppercase text-muted-foreground">Rate{l.rate_custom ? " ✎" : ""}</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          value={l.rate || ""}
                          onChange={(e) => updateLine(l.uid, { rate: Math.max(0, parseFloat(e.target.value) || 0), rate_custom: true })}
                          className={`w-full bg-background border rounded px-2 py-1.5 text-right text-sm tabular-nums ${l.rate_custom ? "border-primary text-primary font-semibold" : "border-border"}`}
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] uppercase text-muted-foreground">Disc%</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={100}
                          value={l.discount_pct || ""}
                          onChange={(e) => updateLine(l.uid, { discount_pct: Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)) })}
                          className="w-full bg-background border border-border rounded px-2 py-1.5 text-right text-sm tabular-nums"
                        />
                      </label>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <input
                          type="checkbox"
                          checked={l.vat}
                          onChange={(e) => updateLine(l.uid, { vat: e.target.checked })}
                        />
                        VAT
                      </label>
                      <span className="font-semibold tabular-nums">{ugx(lineTotal(l))}</span>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>

        {/* Payment row */}
        <div className="border-t border-border bg-muted/30 px-3 sm:px-4 py-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Payment</label>
            <div className="flex flex-wrap gap-1 mt-1">
              {(["cash", "credit", "mobile"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setPaymentMethod(m)}
                  className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
                    paymentMethod === m
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background border-border hover:bg-accent"
                  }`}
                >
                  {m.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Amount Tendered</label>
            <input
              type="number"
              inputMode="decimal"
              value={tendered || ""}
              onChange={(e) => setTendered(Math.max(0, parseFloat(e.target.value) || 0))}
              disabled={paymentMethod !== "cash"}
              className="mt-1 w-full bg-background border border-border rounded px-2 py-1.5 text-right text-sm tabular-nums disabled:opacity-50"
            />
          </div>
          <div>
            <label className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Change Due</label>
            <div className="mt-1 px-2 py-1.5 bg-background border border-border rounded text-right text-sm font-bold tabular-nums">
              {ugx(change)}
            </div>
          </div>
          <Button onClick={postSale} disabled={posting} className="h-10 gap-2 w-full sm:col-span-2 lg:col-span-1">
            {posting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
            <span className="truncate">Post & Print <span className="hidden xl:inline">(Ctrl+Enter)</span></span>
          </Button>
        </div>
      </div>

      {/* Sidebar totals */}
      <div className="lg:w-72 lg:shrink-0 flex flex-col gap-3 order-first lg:order-none">
        <div className="bg-card border border-border rounded-md p-4">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-2">Running Total</div>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="tabular-nums font-medium">{ugx(totals.subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Discount</dt>
              <dd className="tabular-nums">−{ugx(totals.discount)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">VAT ({VAT_RATE}%)</dt>
              <dd className="tabular-nums">{ugx(totals.vat)}</dd>
            </div>
            <div className="border-t border-border pt-2 flex justify-between text-base font-bold">
              <dt>Grand Total</dt>
              <dd className="tabular-nums">{ugx(totals.grand)}</dd>
            </div>
          </dl>
        </div>
        <div className="hidden md:block bg-card border border-border rounded-md p-4 text-xs text-muted-foreground space-y-1">
          <div className="font-semibold text-foreground mb-1">Shortcuts</div>
          <div><kbd className="px-1 py-0.5 bg-muted border rounded font-mono text-[10px]">F3</kbd> Open medicine search</div>
          <div><kbd className="px-1 py-0.5 bg-muted border rounded font-mono text-[10px]">Tab</kbd> Move across cells</div>
          <div><kbd className="px-1 py-0.5 bg-muted border rounded font-mono text-[10px]">Ctrl+Enter</kbd> Post sale & print</div>
        </div>
      </div>

      <MedicineSearchPalette
        open={paletteOpenFor !== null}
        onOpenChange={(v) => !v && setPaletteOpenFor(null)}
      />
    </div>
  );
};

export default POSInlinePage;
