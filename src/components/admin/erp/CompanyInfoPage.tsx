import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Save } from "lucide-react";
import { toast } from "sonner";

const COMPANY_ID = "00000000-0000-0000-0000-000000000001";

const CompanyInfoPage = () => {
  const [form, setForm] = useState({ name: "", legal_name: "", tax_id: "", address: "", phone: "", email: "", currency: "UGX" });
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.from("companies").select("*").eq("id", COMPANY_ID).maybeSingle().then(r => {
      if (r.data) setForm({
        name: r.data.name || "", legal_name: r.data.legal_name || "", tax_id: r.data.tax_id || "",
        address: r.data.address || "", phone: r.data.phone || "", email: r.data.email || "", currency: r.data.currency || "UGX",
      });
      setLoading(false);
    });
  }, []);

  const onSave = async () => {
    setSaving(true);
    const { error } = await supabase.from("companies").update(form).eq("id", COMPANY_ID);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Company info saved");
  };

  if (loading) return <Card><CardContent className="pt-12 text-center text-muted-foreground">Loading…</CardContent></Card>;

  return (
    <Card>
      <CardHeader><CardTitle>Company Information</CardTitle></CardHeader>
      <CardContent className="space-y-4 max-w-2xl">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div><label className="text-xs font-medium">Trading Name *</label><Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="text-xs font-medium">Legal Name</label><Input value={form.legal_name} onChange={e => setForm({ ...form, legal_name: e.target.value })} /></div>
          <div><label className="text-xs font-medium">Tax ID / TIN</label><Input value={form.tax_id} onChange={e => setForm({ ...form, tax_id: e.target.value })} /></div>
          <div><label className="text-xs font-medium">Currency</label><Input value={form.currency} onChange={e => setForm({ ...form, currency: e.target.value })} /></div>
          <div><label className="text-xs font-medium">Phone</label><Input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></div>
          <div><label className="text-xs font-medium">Email</label><Input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></div>
        </div>
        <div><label className="text-xs font-medium">Address</label><Textarea rows={3} value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} /></div>
        <Button onClick={onSave} disabled={saving}><Save className="h-4 w-4 mr-2" />{saving ? "Saving…" : "Save Changes"}</Button>
      </CardContent>
    </Card>
  );
};

export default CompanyInfoPage;
