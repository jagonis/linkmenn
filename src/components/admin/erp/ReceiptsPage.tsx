import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Search } from "lucide-react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { ugx } from "@/lib/format";

const schema = z.object({
  voucher_date: z.string().min(1),
  party_name: z.string().min(1, "Customer required"),
  amount: z.coerce.number().positive("Amount > 0"),
  payment_method: z.enum(["cash", "mobile_money", "bank"]),
  reference: z.string().max(100).optional(),
  narration: z.string().max(300).optional(),
});
type Vals = z.input<typeof schema>;

const RECEIPT_ACC_BY_METHOD: Record<string, string> = { cash: "1001", mobile_money: "1001", bank: "1002" };

const ReceiptsPage = () => {
  const [rows, setRows] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const form = useForm<Vals>({
    resolver: zodResolver(schema),
    defaultValues: { voucher_date: new Date().toISOString().slice(0, 10), party_name: "", amount: 0, payment_method: "cash", reference: "", narration: "" },
  });

  const load = async () => {
    const r = await supabase.from("journals").select("id, voucher_number, voucher_date, party_name, total_amount, narration, reference").eq("voucher_type", "receipt").order("voucher_date", { ascending: false }).limit(100);
    setRows(r.data || []);
  };
  useEffect(() => { load(); }, []);

  const onSubmit = async (v: Vals) => {
    setSaving(true);
    try {
      const cashCode = RECEIPT_ACC_BY_METHOD[v.payment_method];
      const [{ data: cashAcc }, { data: arAcc }, { data: vno }] = await Promise.all([
        supabase.from("accounts").select("id, name").eq("code", cashCode).maybeSingle(),
        supabase.from("accounts").select("id, name").eq("code", "1004").maybeSingle(),
        supabase.rpc("next_voucher_number", { p_voucher_type: "receipt" }),
      ]);
      if (!cashAcc || !arAcc) throw new Error("Cash or A/R account missing in Chart of Accounts");

      const { data: j, error: je } = await supabase.from("journals").insert({
        voucher_type: "receipt", voucher_number: vno as any, voucher_date: v.voucher_date,
        party_name: v.party_name, narration: v.narration, reference: v.reference,
        status: "posted", total_amount: Number(v.amount),
      } as any).select("id").single();
      if (je) throw je;

      const { error: le } = await supabase.from("journal_lines").insert([
        { journal_id: j.id, account_id: cashAcc.id, account_name: cashAcc.name, account_type: "asset", debit: Number(v.amount), credit: 0, entry_date: v.voucher_date, narration: `Receipt from ${v.party_name}` },
        { journal_id: j.id, account_id: arAcc.id, account_name: arAcc.name, account_type: "asset", debit: 0, credit: Number(v.amount), entry_date: v.voucher_date, narration: `Settle A/R for ${v.party_name}` },
      ] as any);
      if (le) throw le;

      toast.success(`Receipt ${vno} posted`);
      setOpen(false); form.reset({ voucher_date: new Date().toISOString().slice(0, 10), party_name: "", amount: 0, payment_method: "cash", reference: "", narration: "" });
      load();
    } catch (e: any) { toast.error(e.message); }
    finally { setSaving(false); }
  };

  const filtered = rows.filter(r => !search || (r.party_name || "").toLowerCase().includes(search.toLowerCase()) || (r.voucher_number || "").includes(search));

  return (
    <div className="space-y-4">
      <Card><CardContent className="pt-6 flex gap-2">
        <div className="relative flex-1"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="Customer or voucher #…" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4 mr-2" />New Receipt</Button>
      </CardContent></Card>

      <Card><CardContent className="pt-6">
        <Table>
          <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Voucher #</TableHead><TableHead>Customer</TableHead><TableHead>Reference</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
          <TableBody>
            {filtered.length === 0 ? <TableRow><TableCell colSpan={5} className="text-center py-12 text-muted-foreground">No receipts yet. Click "New Receipt" to record a customer payment.</TableCell></TableRow> : filtered.map(r => (
              <TableRow key={r.id}>
                <TableCell className="font-mono text-xs">{r.voucher_date}</TableCell>
                <TableCell className="font-mono text-xs">{r.voucher_number}</TableCell>
                <TableCell className="font-medium">{r.party_name}</TableCell>
                <TableCell className="text-xs">{r.reference || "—"}</TableCell>
                <TableCell className="text-right font-mono font-semibold">{ugx(Number(r.total_amount))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent></Card>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="sm:max-w-lg overflow-y-auto">
          <SheetHeader><SheetTitle>New Receipt</SheetTitle></SheetHeader>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3 mt-4">
            <div><label className="text-xs font-medium">Date</label><Input type="date" {...form.register("voucher_date")} /></div>
            <div><label className="text-xs font-medium">Customer Name *</label><Input {...form.register("party_name")} placeholder="e.g. John Doe" />{form.formState.errors.party_name && <p className="text-xs text-destructive">{form.formState.errors.party_name.message}</p>}</div>
            <div><label className="text-xs font-medium">Amount (UGX) *</label><Input type="number" step="any" {...form.register("amount")} />{form.formState.errors.amount && <p className="text-xs text-destructive">{form.formState.errors.amount.message}</p>}</div>
            <div><label className="text-xs font-medium">Payment Method</label>
              <Controller control={form.control} name="payment_method" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
                  <SelectItem value="cash">Cash</SelectItem><SelectItem value="mobile_money">Mobile Money</SelectItem><SelectItem value="bank">Bank Transfer</SelectItem>
                </SelectContent></Select>
              )} />
            </div>
            <div><label className="text-xs font-medium">Reference (optional)</label><Input {...form.register("reference")} placeholder="MoMo TXN ID, Cheque #, etc." /></div>
            <div><label className="text-xs font-medium">Narration</label><Textarea {...form.register("narration")} rows={2} /></div>
            <div className="flex gap-2 pt-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" className="flex-1" disabled={saving}>{saving ? "Posting…" : "Post Receipt"}</Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  );
};

export default ReceiptsPage;
