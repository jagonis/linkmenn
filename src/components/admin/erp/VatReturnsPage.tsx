import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Download } from "lucide-react";
import { ugx } from "@/lib/format";
import * as XLSX from "xlsx";

const VatReturnsPage = () => {
  const [from, setFrom] = useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [outputVat, setOutputVat] = useState(0);
  const [inputVat, setInputVat] = useState(0);
  const [salesNet, setSalesNet] = useState(0);
  const [purchasesNet, setPurchasesNet] = useState(0);

  useEffect(() => {
    const load = async () => {
      // Output VAT (from sales) — credit on VAT Payable account (code 2002)
      const vatAcc = await supabase.from("accounts").select("id").eq("code", "2002").maybeSingle();
      const salesAcc = await supabase.from("accounts").select("id").eq("code", "4001").maybeSingle();
      const stockAcc = await supabase.from("accounts").select("id").eq("code", "1003").maybeSingle();

      if (vatAcc.data) {
        const r = await supabase.from("ledger_entries").select("debit, credit").eq("account_id", vatAcc.data.id).gte("entry_date", from).lte("entry_date", to);
        const out = (r.data || []).reduce((s, e: any) => s + (Number(e.credit) || 0), 0);
        const inp = (r.data || []).reduce((s, e: any) => s + (Number(e.debit) || 0), 0);
        setOutputVat(out); setInputVat(inp);
      }
      if (salesAcc.data) {
        const r = await supabase.from("ledger_entries").select("debit, credit").eq("account_id", salesAcc.data.id).gte("entry_date", from).lte("entry_date", to);
        setSalesNet((r.data || []).reduce((s, e: any) => s + ((Number(e.credit) || 0) - (Number(e.debit) || 0)), 0));
      }
      if (stockAcc.data) {
        const r = await supabase.from("ledger_entries").select("debit, credit").eq("account_id", stockAcc.data.id).gte("entry_date", from).lte("entry_date", to);
        setPurchasesNet((r.data || []).reduce((s, e: any) => s + ((Number(e.debit) || 0) - (Number(e.credit) || 0)), 0));
      }
    };
    load();
  }, [from, to]);

  const payable = outputVat - inputVat;

  const onExport = () => {
    const data = [
      { Item: "Period", Value: `${from} to ${to}` },
      { Item: "Sales (net of VAT)", Value: salesNet },
      { Item: "Output VAT (charged on sales)", Value: outputVat },
      { Item: "Purchases (net of VAT)", Value: purchasesNet },
      { Item: "Input VAT (paid on purchases)", Value: inputVat },
      { Item: "VAT PAYABLE (Output − Input)", Value: payable },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "VAT Return");
    XLSX.writeFile(wb, `vat-return-${from}-to-${to}.xlsx`);
  };

  return (
    <div className="space-y-4">
      <Card><CardContent className="pt-6 grid grid-cols-1 md:grid-cols-3 gap-3">
        <div><label className="text-xs font-medium">From</label><Input type="date" value={from} onChange={e => setFrom(e.target.value)} /></div>
        <div><label className="text-xs font-medium">To</label><Input type="date" value={to} onChange={e => setTo(e.target.value)} /></div>
        <div className="flex items-end"><Button variant="outline" className="w-full" onClick={onExport}><Download className="h-4 w-4 mr-2" />Export XLSX</Button></div>
      </CardContent></Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card><CardContent className="pt-6">
          <h3 className="font-semibold mb-2 text-emerald-700">Output VAT (Sales)</h3>
          <Table>
            <TableBody>
              <TableRow><TableCell>Sales (net of VAT)</TableCell><TableCell className="text-right font-mono">{ugx(salesNet)}</TableCell></TableRow>
              <TableRow><TableCell className="font-semibold">Output VAT</TableCell><TableCell className="text-right font-mono font-semibold">{ugx(outputVat)}</TableCell></TableRow>
            </TableBody>
          </Table>
        </CardContent></Card>
        <Card><CardContent className="pt-6">
          <h3 className="font-semibold mb-2 text-blue-700">Input VAT (Purchases)</h3>
          <Table>
            <TableBody>
              <TableRow><TableCell>Purchases (net of VAT)</TableCell><TableCell className="text-right font-mono">{ugx(purchasesNet)}</TableCell></TableRow>
              <TableRow><TableCell className="font-semibold">Input VAT</TableCell><TableCell className="text-right font-mono font-semibold">{ugx(inputVat)}</TableCell></TableRow>
            </TableBody>
          </Table>
        </CardContent></Card>
      </div>

      <Card className={payable >= 0 ? "border-rose-300" : "border-emerald-300"}>
        <CardContent className="pt-6">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs text-muted-foreground">{payable >= 0 ? "VAT PAYABLE TO URA" : "VAT REFUND DUE"}</div>
              <div className={`text-3xl font-bold ${payable >= 0 ? "text-rose-600" : "text-emerald-600"}`}>{ugx(Math.abs(payable))}</div>
            </div>
            <Table className="w-auto">
              <TableBody>
                <TableRow><TableCell className="text-xs">Output VAT</TableCell><TableCell className="text-right font-mono text-xs">{ugx(outputVat)}</TableCell></TableRow>
                <TableRow><TableCell className="text-xs">Less: Input VAT</TableCell><TableCell className="text-right font-mono text-xs">({ugx(inputVat)})</TableCell></TableRow>
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default VatReturnsPage;
