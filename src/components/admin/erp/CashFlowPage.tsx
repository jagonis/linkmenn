import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ugx } from "@/lib/format";
import { acctTypeFromCode } from "@/lib/erp";

interface Acct { id: string; code: string; name: string; }

const CASH_CODES = ["1001", "1002"]; // Cash, Bank

const CashFlowPage = () => {
  const [accounts, setAccounts] = useState<Acct[]>([]);
  const [entries, setEntries] = useState<any[]>([]);
  const [from, setFrom] = useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));

  useEffect(() => { supabase.from("accounts").select("id, code, name").then(r => setAccounts((r.data || []) as Acct[])); }, []);
  useEffect(() => {
    supabase.from("ledger_entries").select("account_id, debit, credit, narration, entry_date, journal_id, journals(voucher_number, voucher_type, party_name)")
      .gte("entry_date", from).lte("entry_date", to).order("entry_date")
      .then(r => setEntries(r.data || []));
  }, [from, to]);

  const cashIds = useMemo(() => new Set(accounts.filter(a => CASH_CODES.includes(a.code)).map(a => a.id)), [accounts]);

  const flows = useMemo(() => {
    const cashRows = entries.filter(e => cashIds.has(e.account_id));
    let opening = 0; // simplified — assumes starting at zero for the period
    const ops: any[] = [], inv: any[] = [], fin: any[] = [];
    cashRows.forEach(e => {
      const net = (Number(e.debit) || 0) - (Number(e.credit) || 0);
      const vt = e.journals?.voucher_type || "journal";
      const row = { ...e, net, ref: e.journals?.voucher_number, party: e.journals?.party_name };
      if (vt === "sale" || vt === "purchase" || vt === "receipt" || vt === "payment") ops.push(row);
      else if (vt === "contra") fin.push(row);
      else inv.push(row);
    });
    const sum = (rs: any[]) => rs.reduce((s, r) => s + r.net, 0);
    return { ops, inv, fin, opsTotal: sum(ops), invTotal: sum(inv), finTotal: sum(fin), netChange: sum([...ops, ...inv, ...fin]) };
  }, [entries, cashIds]);

  const Section = ({ title, rows, total, color }: any) => (
    <>
      <TableRow className={color}><TableCell colSpan={4} className="font-bold">{title}</TableCell></TableRow>
      {rows.length === 0 && <TableRow><TableCell colSpan={4} className="text-muted-foreground italic pl-8 text-sm">No activity</TableCell></TableRow>}
      {rows.map((r: any, i: number) => (
        <TableRow key={i}>
          <TableCell className="font-mono text-xs pl-8">{r.entry_date}</TableCell>
          <TableCell className="text-xs">{r.ref} — {r.party || r.narration || "—"}</TableCell>
          <TableCell className="text-xs capitalize">{r.journals?.voucher_type}</TableCell>
          <TableCell className={`text-right font-mono ${r.net >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{ugx(r.net)}</TableCell>
        </TableRow>
      ))}
      <TableRow><TableCell colSpan={3} className="font-semibold pl-4">Subtotal</TableCell><TableCell className="text-right font-mono font-semibold border-t">{ugx(total)}</TableCell></TableRow>
    </>
  );

  return (
    <div className="space-y-4">
      <Card><CardContent className="pt-6 grid grid-cols-1 md:grid-cols-2 gap-3">
        <div><label className="text-xs font-medium">From</label><Input type="date" value={from} onChange={e => setFrom(e.target.value)} /></div>
        <div><label className="text-xs font-medium">To</label><Input type="date" value={to} onChange={e => setTo(e.target.value)} /></div>
      </CardContent></Card>

      <Card><CardContent className="pt-6">
        <Table>
          <TableHeader><TableRow><TableHead className="w-28">Date</TableHead><TableHead>Description</TableHead><TableHead>Type</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
          <TableBody>
            <Section title="OPERATING ACTIVITIES (Sales, Purchases, Receipts, Payments)" rows={flows.ops} total={flows.opsTotal} color="bg-blue-500/5" />
            <Section title="INVESTING ACTIVITIES (Other journal cash movements)" rows={flows.inv} total={flows.invTotal} color="bg-amber-500/5" />
            <Section title="FINANCING ACTIVITIES (Contra, transfers)" rows={flows.fin} total={flows.finTotal} color="bg-violet-500/5" />
            <TableRow className={flows.netChange >= 0 ? "bg-emerald-500/10" : "bg-rose-500/10"}>
              <TableCell colSpan={3} className="font-bold">NET CHANGE IN CASH</TableCell>
              <TableCell className="text-right font-mono font-bold">{ugx(flows.netChange)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </CardContent></Card>
    </div>
  );
};

export default CashFlowPage;
