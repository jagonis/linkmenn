import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Search } from "lucide-react";
import { ugx } from "@/lib/format";

const BillsPage = () => {
  const [rows, setRows] = useState<any[]>([]);
  const [search, setSearch] = useState("");

  useEffect(() => {
    supabase.from("journals").select("id, voucher_number, voucher_date, party_name, total_amount, reference, narration, status")
      .eq("voucher_type", "purchase").order("voucher_date", { ascending: false }).limit(200)
      .then(r => setRows(r.data || []));
  }, []);

  const filtered = rows.filter(r => !search || (r.party_name || "").toLowerCase().includes(search.toLowerCase()) || (r.voucher_number || "").includes(search) || (r.reference || "").includes(search));
  const total = filtered.reduce((s, r) => s + (Number(r.total_amount) || 0), 0);

  return (
    <div className="space-y-4">
      <Card><CardContent className="pt-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm text-muted-foreground">Total Purchases (filtered)</h3>
            <div className="text-2xl font-bold">{ugx(total)}</div>
          </div>
          <p className="text-xs text-muted-foreground max-w-xs text-right">Bills are auto-created when you post a GRN. Use the GRN module under Pharmacy/POS to record new supplier bills.</p>
        </div>
      </CardContent></Card>

      <Card><CardContent className="pt-6 space-y-3">
        <div className="relative"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="Supplier, voucher # or invoice ref…" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <Table>
          <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Voucher #</TableHead><TableHead>Supplier</TableHead><TableHead>Invoice Ref</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
          <TableBody>
            {filtered.length === 0 ? <TableRow><TableCell colSpan={6} className="text-center py-12 text-muted-foreground">No supplier bills yet. Post a GRN to create one.</TableCell></TableRow> : filtered.map(r => (
              <TableRow key={r.id}>
                <TableCell className="font-mono text-xs">{r.voucher_date}</TableCell>
                <TableCell className="font-mono text-xs">{r.voucher_number}</TableCell>
                <TableCell className="font-medium">{r.party_name || "—"}</TableCell>
                <TableCell className="text-xs">{r.reference || "—"}</TableCell>
                <TableCell><Badge variant={r.status === "posted" ? "default" : "outline"}>{r.status}</Badge></TableCell>
                <TableCell className="text-right font-mono font-semibold">{ugx(Number(r.total_amount))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent></Card>
    </div>
  );
};

export default BillsPage;
