import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Download } from "lucide-react";
import { ugx } from "@/lib/format";
import { acctTypeFromCode } from "@/lib/erp";
import * as XLSX from "xlsx";

interface Acct { id: string; code: string; name: string; opening_balance: number; }

const ProfitLossPage = () => {
  const [accounts, setAccounts] = useState<Acct[]>([]);
  const [agg, setAgg] = useState<Record<string, { debit: number; credit: number }>>({});
  const [from, setFrom] = useState(new Date(new Date().getFullYear(), 0, 1).toISOString().slice(0, 10));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));

  useEffect(() => { supabase.from("accounts").select("id, code, name, opening_balance").order("code").then(r => setAccounts((r.data || []) as Acct[])); }, []);
  useEffect(() => {
    supabase.from("ledger_entries").select("account_id, debit, credit").gte("entry_date", from).lte("entry_date", to).then(r => {
      const m: Record<string, { debit: number; credit: number }> = {};
      (r.data || []).forEach((e: any) => {
        if (!m[e.account_id]) m[e.account_id] = { debit: 0, credit: 0 };
        m[e.account_id].debit += Number(e.debit) || 0;
        m[e.account_id].credit += Number(e.credit) || 0;
      });
      setAgg(m);
    });
  }, [from, to]);

  const { revenue, expenses, totalRev, totalExp, net } = useMemo(() => {
    const rev: any[] = [], exp: any[] = [];
    accounts.forEach(a => {
      const t = acctTypeFromCode(a.code);
      const x = agg[a.id] || { debit: 0, credit: 0 };
      if (t === "revenue") {
        const amt = x.credit - x.debit;
        if (amt !== 0) rev.push({ ...a, amount: amt });
      } else if (t === "expense") {
        const amt = x.debit - x.credit;
        if (amt !== 0) exp.push({ ...a, amount: amt });
      }
    });
    const tr = rev.reduce((s, r) => s + r.amount, 0);
    const te = exp.reduce((s, r) => s + r.amount, 0);
    return { revenue: rev, expenses: exp, totalRev: tr, totalExp: te, net: tr - te };
  }, [accounts, agg]);

  const onExport = () => {
    const data = [
      ...revenue.map(r => ({ Section: "Revenue", Code: r.code, Account: r.name, Amount: r.amount })),
      { Section: "Total Revenue", Code: "", Account: "", Amount: totalRev },
      ...expenses.map(r => ({ Section: "Expenses", Code: r.code, Account: r.name, Amount: r.amount })),
      { Section: "Total Expenses", Code: "", Account: "", Amount: totalExp },
      { Section: "Net Profit", Code: "", Account: "", Amount: net },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "P&L");
    XLSX.writeFile(wb, `profit-loss-${from}-to-${to}.xlsx`);
  };

  return (
    <div className="space-y-4">
      <Card><CardContent className="pt-6 grid grid-cols-1 md:grid-cols-3 gap-3">
        <div><label className="text-xs font-medium">From</label><Input type="date" value={from} onChange={e => setFrom(e.target.value)} /></div>
        <div><label className="text-xs font-medium">To</label><Input type="date" value={to} onChange={e => setTo(e.target.value)} /></div>
        <div className="flex items-end"><Button variant="outline" className="w-full" onClick={onExport}><Download className="h-4 w-4 mr-2" />Export XLSX</Button></div>
      </CardContent></Card>

      <Card><CardContent className="pt-6">
        <Table>
          <TableHeader><TableRow><TableHead>Account</TableHead><TableHead className="text-right">Amount (UGX)</TableHead></TableRow></TableHeader>
          <TableBody>
            <TableRow className="bg-emerald-500/5"><TableCell className="font-bold">REVENUE</TableCell><TableCell /></TableRow>
            {revenue.map(r => (<TableRow key={r.id}><TableCell className="pl-8"><span className="font-mono text-xs text-muted-foreground mr-2">{r.code}</span>{r.name}</TableCell><TableCell className="text-right font-mono">{ugx(r.amount)}</TableCell></TableRow>))}
            <TableRow><TableCell className="font-semibold pl-4">Total Revenue</TableCell><TableCell className="text-right font-mono font-semibold border-t">{ugx(totalRev)}</TableCell></TableRow>

            <TableRow className="bg-rose-500/5"><TableCell className="font-bold pt-6">EXPENSES</TableCell><TableCell /></TableRow>
            {expenses.map(r => (<TableRow key={r.id}><TableCell className="pl-8"><span className="font-mono text-xs text-muted-foreground mr-2">{r.code}</span>{r.name}</TableCell><TableCell className="text-right font-mono">{ugx(r.amount)}</TableCell></TableRow>))}
            <TableRow><TableCell className="font-semibold pl-4">Total Expenses</TableCell><TableCell className="text-right font-mono font-semibold border-t">{ugx(totalExp)}</TableCell></TableRow>

            <TableRow className={net >= 0 ? "bg-emerald-500/10" : "bg-rose-500/10"}>
              <TableCell className="font-bold text-lg">NET {net >= 0 ? "PROFIT" : "LOSS"}</TableCell>
              <TableCell className="text-right font-mono font-bold text-lg">{ugx(Math.abs(net))}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent></Card>
    </div>
  );
};

export default ProfitLossPage;
