import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Search } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { ugx } from "@/lib/format";

const schema = z.object({
  employee_code: z.string().min(1).max(20),
  full_name: z.string().min(2).max(120),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  national_id: z.string().optional(),
  tin: z.string().optional(),
  nssf_number: z.string().optional(),
  job_title: z.string().optional(),
  department: z.string().optional(),
  hire_date: z.string().min(1),
  basic_salary: z.coerce.number().min(0),
  allowances: z.coerce.number().min(0).default(0),
  bank_name: z.string().optional(),
  bank_account: z.string().optional(),
});
type Vals = z.input<typeof schema>;

const EmployeesPage = () => {
  const [rows, setRows] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);

  const form = useForm<Vals>({
    resolver: zodResolver(schema),
    defaultValues: { employee_code: "", full_name: "", hire_date: new Date().toISOString().slice(0, 10), basic_salary: 0, allowances: 0 },
  });

  const load = async () => {
    const r = await supabase.from("employees").select("*").order("full_name");
    setRows(r.data || []);
  };
  useEffect(() => { load(); }, []);

  const openNew = () => {
    setEditing(null);
    const next = `EMP-${String(rows.length + 1).padStart(3, "0")}`;
    form.reset({ employee_code: next, full_name: "", hire_date: new Date().toISOString().slice(0, 10), basic_salary: 0, allowances: 0 });
    setOpen(true);
  };
  const openEdit = (e: any) => { setEditing(e); form.reset(e); setOpen(true); };

  const onSubmit = async (v: Vals) => {
    const payload = { ...v, email: v.email || null };
    const { error } = editing
      ? await supabase.from("employees").update(payload).eq("id", editing.id)
      : await supabase.from("employees").insert([payload as any]);
    if (error) return toast.error(error.message);
    toast.success(editing ? "Updated" : "Added");
    setOpen(false); load();
  };

  const filtered = rows.filter(r => !search || r.full_name.toLowerCase().includes(search.toLowerCase()) || r.employee_code.includes(search));

  return (
    <div className="space-y-4">
      <Card><CardContent className="pt-6 flex gap-2">
        <div className="relative flex-1"><Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" /><Input className="pl-8" placeholder="Name or code…" value={search} onChange={e => setSearch(e.target.value)} /></div>
        <Button onClick={openNew}><Plus className="h-4 w-4 mr-2" />Add Employee</Button>
      </CardContent></Card>

      <Card><CardContent className="pt-6">
        <Table>
          <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>Job</TableHead><TableHead>Phone</TableHead><TableHead className="text-right">Basic</TableHead><TableHead className="text-right">Allowances</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>
            {filtered.length === 0 ? <TableRow><TableCell colSpan={7} className="text-center py-12 text-muted-foreground">No employees yet.</TableCell></TableRow> : filtered.map(e => (
              <TableRow key={e.id} className="cursor-pointer hover:bg-muted/50" onClick={() => openEdit(e)}>
                <TableCell className="font-mono text-xs">{e.employee_code}</TableCell>
                <TableCell className="font-medium">{e.full_name}</TableCell>
                <TableCell className="text-xs">{e.job_title || "—"}</TableCell>
                <TableCell className="text-xs">{e.phone || "—"}</TableCell>
                <TableCell className="text-right font-mono">{ugx(Number(e.basic_salary))}</TableCell>
                <TableCell className="text-right font-mono">{ugx(Number(e.allowances))}</TableCell>
                <TableCell><Badge variant={e.is_active ? "default" : "outline"}>{e.is_active ? "Active" : "Inactive"}</Badge></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent></Card>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="sm:max-w-xl overflow-y-auto">
          <SheetHeader><SheetTitle>{editing ? "Edit" : "New"} Employee</SheetTitle></SheetHeader>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3 mt-4">
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-xs font-medium">Code *</label><Input {...form.register("employee_code")} /></div>
              <div><label className="text-xs font-medium">Hire Date *</label><Input type="date" {...form.register("hire_date")} /></div>
            </div>
            <div><label className="text-xs font-medium">Full Name *</label><Input {...form.register("full_name")} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-xs font-medium">Job Title</label><Input {...form.register("job_title")} /></div>
              <div><label className="text-xs font-medium">Department</label><Input {...form.register("department")} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-xs font-medium">Phone</label><Input {...form.register("phone")} /></div>
              <div><label className="text-xs font-medium">Email</label><Input type="email" {...form.register("email")} /></div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div><label className="text-xs font-medium">National ID</label><Input {...form.register("national_id")} /></div>
              <div><label className="text-xs font-medium">TIN</label><Input {...form.register("tin")} /></div>
              <div><label className="text-xs font-medium">NSSF #</label><Input {...form.register("nssf_number")} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-xs font-medium">Basic Salary (UGX) *</label><Input type="number" step="any" {...form.register("basic_salary")} /></div>
              <div><label className="text-xs font-medium">Allowances (UGX)</label><Input type="number" step="any" {...form.register("allowances")} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-xs font-medium">Bank Name</label><Input {...form.register("bank_name")} /></div>
              <div><label className="text-xs font-medium">Bank Account</label><Input {...form.register("bank_account")} /></div>
            </div>
            <div className="flex gap-2 pt-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" className="flex-1">{editing ? "Update" : "Create"}</Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  );
};

export default EmployeesPage;
