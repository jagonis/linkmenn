import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Download } from "lucide-react";
import { ugx } from "@/lib/format";
import { acctTypeFromCode, closingBalance } from "@/lib/erp";
import * as XLSX from "xlsx";

interface Acct { id: string; code: string; name: string; opening_balance: number; }

const BalanceSheetPage = () => {
  const [accounts, setAccounts] = useState<Acct[]>([]);
  const [agg, setAgg] = useState<Record<string, { debit: number; credit: number }>>({});
  const [asOf, setAsOf] = useState(new Date().toISOString().slice(0, 10));

  useEffect(() => { supabase.from("accounts").select("id, code, name, opening_balance").order("code").then(r => setAccounts((r.data || []) as Acct[])); }, []);
  useEffect(() => {
    supabase.from("ledger_entries").select("account_id, debit, credit").lte("entry_date", asOf).then(r => {
      const m: Record<string, { debit: number; credit: number }> = {};
      (r.data || []).forEach((e: any) => {
        if (!m[e.account_id]) m[e.account_id] = { debit: 0, credit: 0 };
        m[e.account_id].debit += Number(e.debit) || 0;
        m[e.account_id].credit += Number(e.credit) || 0;
      });
      setAgg(m);
    });
  }, [asOf]);

  const sections = useMemo(() => {
    const groups: { asset: any[]; liability: any[]; equity: any[]; revenue: any[]; expense: any[] } = { asset: [], liability: [], equity: [], revenue: [], expense: [] };
    accounts.forEach(a => {
      const t = acctTypeFromCode(a.code);
      const x = agg[a.id] || { debit: 0, credit: 0 };
      const close = closingBalance(t, Number(a.opening_balance) || 0, x.debit, x.credit);
      if (close !== 0) groups[t].push({ ...a, type: t, balance: close });
    });
    const totalAssets = groups.asset.reduce((s, r) => s + r.balance, 0);
    const totalLiab = groups.liability.reduce((s, r) => s + r.balance, 0);
    const totalEq = groups.equity.reduce((s, r) => s + r.balance, 0);
    const retained = groups.revenue.reduce((s, r) => s + r.balance, 0) - groups.expense.reduce((s, r) => s + r.balance, 0);
    return { ...groups, totalAssets, totalLiab, totalEq, retained, totalLiabEq: totalLiab + totalEq + retained };
  }, [accounts, agg]);

  const onExport = () => {
    const rows = [
      ...sections.asset.map((r: any) => ({ Section: "Assets", Code: r.code, Account: r.name, Amount: r.balance })),
      { Section: "Total Assets", Code: "", Account: "", Amount: sections.totalAssets },
      ...sections.liability.map((r: any) => ({ Section: "Liabilities", Code: r.code, Account: r.name, Amount: r.balance })),
      ...sections.equity.map((r: any) => ({ Section: "Equity", Code: r.code, Account: r.name, Amount: r.balance })),
      { Section: "Retained Earnings", Code: "", Account: "", Amount: sections.retained },
      { Section: "Total Liab + Equity", Code: "", Account: "", Amount: sections.totalLiabEq },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Balance Sheet");
    XLSX.writeFile(wb, `balance-sheet-${asOf}.xlsx`);
  };

  const renderSection = (title: string, items: any[], total: number, color: string) => (
    <>
      <TableRow className={color}><TableCell className="font-bold">{title}</TableCell><TableCell /></TableRow>
      {items.map((r: any) => (
        <TableRow key={r.id}><TableCell className="pl-8"><span className="font-mono text-xs text-muted-foreground mr-2">{r.code}</span>{r.name}</TableCell><TableCell className="text-right font-mono">{ugx(r.balance)}</TableCell></TableRow>
      ))}
      <TableRow><TableCell className="font-semibold pl-4">Total {title}</TableCell><TableCell className="text-right font-mono font-semibold border-t">{ugx(total)}</TableCell></TableRow>
    </>
  );

  return (
    <div className="space-y-4">
      <Card><CardContent className="pt-6 grid grid-cols-1 md:grid-cols-3 gap-3">
        <div><label className="text-xs font-medium">As of</label><Input type="date" value={asOf} onChange={e => setAsOf(e.target.value)} /></div>
        <div className="md:col-span-2 flex items-end justify-end"><Button variant="outline" onClick={onExport}><Download className="h-4 w-4 mr-2" />Export XLSX</Button></div>
      </CardContent></Card>

      <Card><CardContent className="pt-6">
        <Table>
          <TableHeader><TableRow><TableHead>Account</TableHead><TableHead className="text-right">Balance (UGX)</TableHead></TableRow></TableHeader>
          <TableBody>
            {renderSection("ASSETS", sections.asset, sections.totalAssets, "bg-blue-500/5")}
            {renderSection("LIABILITIES", sections.liability, sections.totalLiab, "bg-amber-500/5")}
            {renderSection("EQUITY", sections.equity, sections.totalEq, "bg-violet-500/5")}
            <TableRow><TableCell className="pl-8 italic">Retained Earnings (current period P&L)</TableCell><TableCell className="text-right font-mono">{ugx(sections.retained)}</TableCell></TableRow>
            <TableRow className="bg-primary/10">
              <TableCell className="font-bold">TOTAL LIABILITIES + EQUITY</TableCell>
              <TableCell className="text-right font-mono font-bold">{ugx(sections.totalLiabEq)}</TableCell>
            </TableRow>
            <TableRow className={Math.abs(sections.totalAssets - sections.totalLiabEq) < 1 ? "bg-emerald-500/5" : "bg-rose-500/10"}>
              <TableCell className="text-xs italic">Difference (should be 0)</TableCell>
              <TableCell className="text-right font-mono text-xs">{ugx(sections.totalAssets - sections.totalLiabEq)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent></Card>
    </div>
  );
};

export default BalanceSheetPage;
