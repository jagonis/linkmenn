import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { ArrowDownCircle, ArrowUpCircle, Search } from "lucide-react";
import { ugx } from "@/lib/format";

interface Move { id: string; date: string; medicine: string; batch: string; type: "IN" | "OUT"; qty: number; ref: string; value: number; }

const StockMovementPage = () => {
  const [rows, setRows] = useState<Move[]>([]);
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState(new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      // INs from GRN lines
      const grnRes = await supabase
        .from("grn_lines")
        .select("id, qty_received, rate, batch_number, created_at, medicine_id, medicines(name), goods_received_notes(grn_number, grn_date)")
        .gte("created_at", from)
        .lte("created_at", to + "T23:59:59")
        .order("created_at", { ascending: false });

      // OUTs from sales (orders + items)
      const salesRes = await supabase
        .from("order_items")
        .select("id, quantity, unit_price, created_at, medicines(name), orders(id, customer_name, created_at)")
        .gte("created_at", from)
        .lte("created_at", to + "T23:59:59")
        .order("created_at", { ascending: false });

      const ins: Move[] = (grnRes.data || []).map((g: any) => ({
        id: "in-" + g.id,
        date: g.goods_received_notes?.grn_date || g.created_at?.slice(0, 10),
        medicine: g.medicines?.name || "—",
        batch: g.batch_number || "—",
        type: "IN",
        qty: g.qty_received || 0,
        ref: g.goods_received_notes?.grn_number || "GRN",
        value: (g.qty_received || 0) * (g.rate || 0),
      }));
      const outs: Move[] = (salesRes.data || []).map((s: any) => ({
        id: "out-" + s.id,
        date: (s.orders?.created_at || s.created_at)?.slice(0, 10),
        medicine: s.medicines?.name || "—",
        batch: "—",
        type: "OUT",
        qty: s.quantity || 0,
        ref: s.orders?.customer_name || "POS",
        value: (s.quantity || 0) * (s.unit_price || 0),
      }));
      setRows([...ins, ...outs].sort((a, b) => b.date.localeCompare(a.date)));
      setLoading(false);
    };
    load();
  }, [from, to]);

  const filtered = useMemo(
    () => rows.filter(r => !search || r.medicine.toLowerCase().includes(search.toLowerCase()) || r.batch.includes(search) || r.ref.toLowerCase().includes(search.toLowerCase())),
    [rows, search]
  );
  const totals = useMemo(() => ({
    inQty: filtered.filter(r => r.type === "IN").reduce((s, r) => s + r.qty, 0),
    outQty: filtered.filter(r => r.type === "OUT").reduce((s, r) => s + r.qty, 0),
    inVal: filtered.filter(r => r.type === "IN").reduce((s, r) => s + r.value, 0),
    outVal: filtered.filter(r => r.type === "OUT").reduce((s, r) => s + r.value, 0),
  }), [filtered]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <Card><CardContent className="pt-4"><div className="text-xs text-muted-foreground">Stock In (qty)</div><div className="text-2xl font-bold text-emerald-600">{totals.inQty}</div></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="text-xs text-muted-foreground">Stock Out (qty)</div><div className="text-2xl font-bold text-rose-600">{totals.outQty}</div></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="text-xs text-muted-foreground">Purchase Value</div><div className="text-xl font-bold">{ugx(totals.inVal)}</div></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="text-xs text-muted-foreground">Sales Value</div><div className="text-xl font-bold">{ugx(totals.outVal)}</div></CardContent></Card>
      </div>

      <Card>
        <CardContent className="pt-6 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
            <div className="relative md:col-span-2">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-8" placeholder="Medicine, batch or reference…" value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <Input type="date" value={from} onChange={e => setFrom(e.target.value)} />
            <Input type="date" value={to} onChange={e => setTo(e.target.value)} />
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-28">Date</TableHead>
                <TableHead>Medicine</TableHead>
                <TableHead>Batch</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead className="text-right">Value</TableHead>
                <TableHead>Reference</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={7} className="text-center py-12 text-muted-foreground">Loading…</TableCell></TableRow>
              ) : filtered.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="text-center py-12 text-muted-foreground">No movements in this period</TableCell></TableRow>
              ) : filtered.slice(0, 200).map(r => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono text-xs">{r.date}</TableCell>
                  <TableCell className="font-medium">{r.medicine}</TableCell>
                  <TableCell className="font-mono text-xs">{r.batch}</TableCell>
                  <TableCell>
                    {r.type === "IN" ? (
                      <Badge className="bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20"><ArrowDownCircle className="h-3 w-3 mr-1" />IN</Badge>
                    ) : (
                      <Badge className="bg-rose-500/10 text-rose-600 hover:bg-rose-500/20"><ArrowUpCircle className="h-3 w-3 mr-1" />OUT</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-mono">{r.qty}</TableCell>
                  <TableCell className="text-right font-mono">{ugx(r.value)}</TableCell>
                  <TableCell className="text-xs">{r.ref}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {filtered.length > 200 && <p className="text-xs text-muted-foreground text-center">Showing first 200 of {filtered.length}. Narrow the date range to see more.</p>}
        </CardContent>
      </Card>
    </div>
  );
};

export default StockMovementPage;
