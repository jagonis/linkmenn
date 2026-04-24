import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Play, Plus } from "lucide-react";
import { toast } from "sonner";
import { ugx } from "@/lib/format";

// Simplified Uganda PAYE bands (monthly)
const calcPaye = (gross: number) => {
  if (gross <= 235000) return 0;
  if (gross <= 335000) return (gross - 235000) * 0.10;
  if (gross <= 410000) return 10000 + (gross - 335000) * 0.20;
  if (gross <= 10000000) return 25000 + (gross - 410000) * 0.30;
  return 25000 + (10000000 - 410000) * 0.30 + (gross - 10000000) * 0.40;
};
const calcNssfEmployee = (gross: number) => gross * 0.05;
const calcNssfEmployer = (gross: number) => gross * 0.10;

const PayRunsPage = () => {
  const [runs, setRuns] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [period, setPeriod] = useState({ start: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10), end: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).toISOString().slice(0, 10) });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [running, setRunning] = useState(false);

  const load = async () => {
    const [r, e] = await Promise.all([
      supabase.from("pay_runs").select("*").order("pay_date", { ascending: false }),
      supabase.from("employees").select("*").eq("is_active", true).order("full_name"),
    ]);
    setRuns(r.data || []); setEmployees(e.data || []);
  };
  useEffect(() => { load(); }, []);

  const totals = useMemo(() => {
    const picked = employees.filter(e => selected.has(e.id));
    const rows = picked.map(e => {
      const gross = Number(e.basic_salary) + Number(e.allowances || 0);
      const paye = calcPaye(gross);
      const nssfE = calcNssfEmployee(gross);
      const nssfR = calcNssfEmployer(gross);
      return { ...e, gross, paye, nssfE, nssfR, net: gross - paye - nssfE };
    });
    return {
      rows,
      gross: rows.reduce((s, r) => s + r.gross, 0),
      paye: rows.reduce((s, r) => s + r.paye, 0),
      nssfE: rows.reduce((s, r) => s + r.nssfE, 0),
      nssfR: rows.reduce((s, r) => s + r.nssfR, 0),
      net: rows.reduce((s, r) => s + r.net, 0),
    };
  }, [employees, selected]);

  const openNew = () => {
    setSelected(new Set(employees.map(e => e.id)));
    setOpen(true);
  };

  const runPayroll = async () => {
    if (totals.rows.length === 0) return toast.error("Select at least one employee");
    setRunning(true);
    try {
      const { data: vno } = await supabase.rpc("next_voucher_number", { p_voucher_type: "payrun" });
      const { data: pr, error: prE } = await supabase.from("pay_runs").insert({
        run_number: vno as any, period_start: period.start, period_end: period.end,
        pay_date: period.end, status: "draft",
        total_gross: totals.gross, total_paye: totals.paye, total_nssf: totals.nssfE + totals.nssfR, total_net: totals.net,
      }).select("id").single();
      if (prE) throw prE;

      const slips = totals.rows.map(r => ({
        pay_run_id: pr.id, employee_id: r.id,
        basic: Number(r.basic_salary), allowances: Number(r.allowances || 0),
        gross: r.gross, paye: r.paye, nssf_employee: r.nssfE, nssf_employer: r.nssfR,
        net_pay: r.net,
      }));
      const { error: slErr } = await supabase.from("payslips").insert(slips);
      if (slErr) throw slErr;

      toast.success(`Pay run ${vno} created with ${slips.length} payslips`);
      setOpen(false); load();
    } catch (e: any) { toast.error(e.message); }
    finally { setRunning(false); }
  };

  return (
    <div className="space-y-4">
      <Card><CardContent className="pt-6 flex justify-between items-center">
        <div><h3 className="font-semibold">Pay Runs</h3><p className="text-xs text-muted-foreground">Process monthly payroll with auto PAYE & NSSF calculations.</p></div>
        <Button onClick={openNew} disabled={employees.length === 0}><Plus className="h-4 w-4 mr-2" />New Pay Run</Button>
      </CardContent></Card>

      <Card><CardContent className="pt-6">
        <Table>
          <TableHeader><TableRow><TableHead>Run #</TableHead><TableHead>Period</TableHead><TableHead>Pay Date</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Gross</TableHead><TableHead className="text-right">PAYE</TableHead><TableHead className="text-right">NSSF</TableHead><TableHead className="text-right">Net</TableHead></TableRow></TableHeader>
          <TableBody>
            {runs.length === 0 ? <TableRow><TableCell colSpan={8} className="text-center py-12 text-muted-foreground">No pay runs yet. Add employees first, then create a pay run.</TableCell></TableRow> : runs.map(r => (
              <TableRow key={r.id}>
                <TableCell className="font-mono text-xs">{r.run_number}</TableCell>
                <TableCell className="text-xs">{r.period_start} → {r.period_end}</TableCell>
                <TableCell className="font-mono text-xs">{r.pay_date}</TableCell>
                <TableCell><Badge variant={r.status === "paid" ? "default" : "outline"}>{r.status}</Badge></TableCell>
                <TableCell className="text-right font-mono">{ugx(Number(r.total_gross))}</TableCell>
                <TableCell className="text-right font-mono">{ugx(Number(r.total_paye))}</TableCell>
                <TableCell className="text-right font-mono">{ugx(Number(r.total_nssf))}</TableCell>
                <TableCell className="text-right font-mono font-semibold">{ugx(Number(r.total_net))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent></Card>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="sm:max-w-3xl overflow-y-auto">
          <SheetHeader><SheetTitle>New Pay Run</SheetTitle></SheetHeader>
          <div className="space-y-4 mt-4">
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-xs font-medium">Period Start</label><Input type="date" value={period.start} onChange={e => setPeriod({ ...period, start: e.target.value })} /></div>
              <div><label className="text-xs font-medium">Period End</label><Input type="date" value={period.end} onChange={e => setPeriod({ ...period, end: e.target.value })} /></div>
            </div>
            <Table>
              <TableHeader><TableRow>
                <TableHead className="w-10"><Checkbox checked={selected.size === employees.length} onCheckedChange={(c) => setSelected(c ? new Set(employees.map(e => e.id)) : new Set())} /></TableHead>
                <TableHead>Employee</TableHead>
                <TableHead className="text-right">Gross</TableHead>
                <TableHead className="text-right">PAYE</TableHead>
                <TableHead className="text-right">NSSF (5%)</TableHead>
                <TableHead className="text-right">Net</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {employees.map(e => {
                  const gross = Number(e.basic_salary) + Number(e.allowances || 0);
                  const paye = calcPaye(gross), nssfE = calcNssfEmployee(gross);
                  return (
                    <TableRow key={e.id}>
                      <TableCell><Checkbox checked={selected.has(e.id)} onCheckedChange={(c) => { const s = new Set(selected); if (c) s.add(e.id); else s.delete(e.id); setSelected(s); }} /></TableCell>
                      <TableCell><div className="font-medium">{e.full_name}</div><div className="text-xs text-muted-foreground">{e.employee_code}</div></TableCell>
                      <TableCell className="text-right font-mono">{ugx(gross)}</TableCell>
                      <TableCell className="text-right font-mono text-rose-600">{ugx(paye)}</TableCell>
                      <TableCell className="text-right font-mono text-rose-600">{ugx(nssfE)}</TableCell>
                      <TableCell className="text-right font-mono font-semibold">{ugx(gross - paye - nssfE)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
              <TableFooter><TableRow>
                <TableCell colSpan={2}>Totals ({totals.rows.length} selected)</TableCell>
                <TableCell className="text-right font-mono">{ugx(totals.gross)}</TableCell>
                <TableCell className="text-right font-mono">{ugx(totals.paye)}</TableCell>
                <TableCell className="text-right font-mono">{ugx(totals.nssfE)}</TableCell>
                <TableCell className="text-right font-mono font-bold">{ugx(totals.net)}</TableCell>
              </TableRow></TableFooter>
            </Table>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setOpen(false)}>Cancel</Button>
              <Button onClick={runPayroll} disabled={running || totals.rows.length === 0} className="flex-1"><Play className="h-4 w-4 mr-2" />{running ? "Running…" : "Generate Pay Run"}</Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
};

export default PayRunsPage;
