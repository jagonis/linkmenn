import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Download, Search } from "lucide-react";
import { ugx } from "@/lib/format";
import * as XLSX from "xlsx";

interface Cust { id: string; customer_name: string; customer_phone: string | null; credit_balance: number; last_purchase_date: string | null; }

const AgedDebtorsPage = () => {
  const [rows, setRows] = useState<Cust[]>([]);
  const [search, setSearch] = useState("");

  useEffect(() => {
    supabase.from("customer_credits").select("id, customer_name, customer_phone, credit_balance, last_purchase_date")
      .gt("credit_balance", 0).order("credit_balance", { ascending: false })
      .then(r => setRows((r.data || []) as Cust[]));
  }, []);

  const data = useMemo(() => {
    const today = new Date();
    return rows.filter(r => !search || r.customer_name.toLowerCase().includes(search.toLowerCase()) || (r.customer_phone || "").includes(search))
      .map(r => {
        const lp = r.last_purchase_date ? new Date(r.last_purchase_date) : null;
        const days = lp ? Math.floor((today.getTime() - lp.getTime()) / 86400000) : 999;
        const bal = Number(r.credit_balance) || 0;
        return {
          ...r,
          days,
          b0_30: days <= 30 ? bal : 0,
          b31_60: days > 30 && days <= 60 ? bal : 0,
          b61_90: days > 60 && days <= 90 ? bal : 0,
          b90_plus: days > 90 ? bal : 0,
        };
      });
  }, [rows, search]);

  const totals = useMemo(() => ({
    b0_30: data.reduce((s, r) => s + r.b0_30, 0),
    b31_60: data.reduce((s, r) => s + r.b31_60, 0),
    b61_90: data.reduce((s, r) => s + r.b61_90, 0),
    b90_plus: data.reduce((s, r) => s + r.b90_plus, 0),
    total: data.reduce((s, r) => s + (Number(r.credit_balance) || 0), 0),
  }), [data]);

  const onExport = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data.map(r => ({
      Customer: r.customer_name, Phone: r.customer_phone || "", "Days Since Last Purchase": r.days,
      "0-30": r.b0_30, "31-60": r.b31_60, "61-90": r.b61_90, "90+": r.b90_plus, Total: Number(r.credit_balance),
    }))), "Aged Debtors");
    XLSX.writeFile(wb, `aged-debtors-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <Card><CardContent className="pt-4"><div className="text-xs text-muted-foreground">Current (0-30)</div><div className="text-lg font-bold text-emerald-600">{ugx(totals.b0_30)}</div></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="text-xs text-muted-foreground">31-60 days</div><div className="text-lg font-bold text-amber-600">{ugx(totals.b31_60)}</div></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="text-xs text-muted-foreground">61-90 days</div><div className="text-lg font-bold text-orange-600">{ugx(totals.b61_90)}</div></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="text-xs text-muted-foreground">90+ days</div><div className="text-lg font-bold text-rose-600">{ugx(totals.b90_plus)}</div></CardContent></Card>
        <Card><CardContent className="pt-4"><div className="text-xs text-muted-foreground">Total Outstanding</div><div className="text-lg font-bold">{ugx(totals.total)}</div></CardContent></Card>
      </div>

      <Card><CardContent className="pt-6 space-y-3">
        <div className="flex gap-2">
          <div className="relative flex-1"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="Customer or phone…" value={search} onChange={e => setSearch(e.target.value)} /></div>
          <Button variant="outline" onClick={onExport}><Download className="h-4 w-4 mr-2" />Export</Button>
        </div>
        <Table>
          <TableHeader><TableRow><TableHead>Customer</TableHead><TableHead>Phone</TableHead><TableHead className="text-right">Days</TableHead><TableHead className="text-right">0-30</TableHead><TableHead className="text-right">31-60</TableHead><TableHead className="text-right">61-90</TableHead><TableHead className="text-right">90+</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
          <TableBody>
            {data.length === 0 ? <TableRow><TableCell colSpan={8} className="text-center py-12 text-muted-foreground">No outstanding debtors 🎉</TableCell></TableRow> : data.map(r => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">{r.customer_name}</TableCell>
                <TableCell className="text-xs">{r.customer_phone || "—"}</TableCell>
                <TableCell className="text-right font-mono text-xs">{r.days}</TableCell>
                <TableCell className="text-right font-mono">{r.b0_30 ? ugx(r.b0_30) : "—"}</TableCell>
                <TableCell className="text-right font-mono">{r.b31_60 ? ugx(r.b31_60) : "—"}</TableCell>
                <TableCell className="text-right font-mono">{r.b61_90 ? ugx(r.b61_90) : "—"}</TableCell>
                <TableCell className="text-right font-mono text-rose-600">{r.b90_plus ? ugx(r.b90_plus) : "—"}</TableCell>
                <TableCell className="text-right font-mono font-semibold">{ugx(Number(r.credit_balance))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter><TableRow>
            <TableCell colSpan={3}>Totals</TableCell>
            <TableCell className="text-right font-mono">{ugx(totals.b0_30)}</TableCell>
            <TableCell className="text-right font-mono">{ugx(totals.b31_60)}</TableCell>
            <TableCell className="text-right font-mono">{ugx(totals.b61_90)}</TableCell>
            <TableCell className="text-right font-mono">{ugx(totals.b90_plus)}</TableCell>
            <TableCell className="text-right font-mono font-bold">{ugx(totals.total)}</TableCell>
          </TableRow></TableFooter>
        </Table>
      </CardContent></Card>
    </div>
  );
};

export default AgedDebtorsPage;
