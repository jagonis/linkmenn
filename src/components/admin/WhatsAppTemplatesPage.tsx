import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Plus, Edit, Trash2, MessageCircle, Star, Copy } from "lucide-react";
import { AVAILABLE_VARIABLES, renderTemplate } from "@/lib/whatsapp-template";
import { toast } from "sonner";

interface Template {
  id: string;
  name: string;
  category: string;
  body: string;
  is_default: boolean;
  updated_at: string;
}

const CATEGORIES = [
  { value: "reminder", label: "Payment Reminder" },
  { value: "statement", label: "Account Statement" },
  { value: "thank_you", label: "Thank You" },
  { value: "custom", label: "Custom" },
];

const SAMPLE_VARS = AVAILABLE_VARIABLES.reduce((acc, v) => ({ ...acc, [v.key]: v.example }), {});

const WhatsAppTemplatesPage = () => {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Template | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  // Form state
  const [name, setName] = useState("");
  const [category, setCategory] = useState("reminder");
  const [body, setBody] = useState("");
  const [isDefault, setIsDefault] = useState(false);

  const fetchTemplates = async () => {
    setLoading(true);
    const { data } = await supabase.from("whatsapp_templates").select("*").order("category").order("name");
    setTemplates((data as Template[]) || []);
    setLoading(false);
  };

  useEffect(() => { fetchTemplates(); }, []);

  const openNew = () => {
    setEditing(null);
    setName("");
    setCategory("reminder");
    setBody("Hello {{customer_name}},\n\n");
    setIsDefault(false);
    setDialogOpen(true);
  };

  const openEdit = (t: Template) => {
    setEditing(t);
    setName(t.name);
    setCategory(t.category);
    setBody(t.body);
    setIsDefault(t.is_default);
    setDialogOpen(true);
  };

  const save = async () => {
    if (!name.trim() || !body.trim()) {
      toast.error("Name and body are required");
      return;
    }
    // If marking as default, clear other defaults in same category
    if (isDefault) {
      await supabase.from("whatsapp_templates").update({ is_default: false }).eq("category", category);
    }
    const payload = { name: name.trim(), category, body, is_default: isDefault };
    const { error } = editing
      ? await supabase.from("whatsapp_templates").update(payload).eq("id", editing.id)
      : await supabase.from("whatsapp_templates").insert(payload);
    if (error) { toast.error(error.message); return; }
    toast.success(editing ? "Template updated" : "Template created");
    setDialogOpen(false);
    fetchTemplates();
  };

  const remove = async (t: Template) => {
    if (!confirm(`Delete template "${t.name}"?`)) return;
    const { error } = await supabase.from("whatsapp_templates").delete().eq("id", t.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Template deleted");
    fetchTemplates();
  };

  const duplicate = async (t: Template) => {
    const { error } = await supabase.from("whatsapp_templates").insert({
      name: `${t.name} (copy)`,
      category: t.category,
      body: t.body,
      is_default: false,
    });
    if (error) { toast.error(error.message); return; }
    toast.success("Template duplicated");
    fetchTemplates();
  };

  const insertVariable = (key: string) => {
    setBody((b) => `${b}{{${key}}}`);
  };

  const grouped = CATEGORIES.map((c) => ({
    ...c,
    items: templates.filter((t) => t.category === c.value),
  }));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-green-600" /> WhatsApp Message Templates
          </h2>
          <p className="text-sm text-muted-foreground">Customize reminders and statements with dynamic variables.</p>
        </div>
        <Button onClick={openNew} className="gap-1.5">
          <Plus className="h-4 w-4" /> New Template
        </Button>
      </div>

      {/* Variable reference */}
      <div className="bg-muted/40 border border-border rounded-xl p-4">
        <p className="text-xs font-semibold mb-2">Available Variables</p>
        <div className="flex flex-wrap gap-1.5">
          {AVAILABLE_VARIABLES.map((v) => (
            <Badge key={v.key} variant="outline" className="font-mono text-[10px]" title={v.label}>
              {`{{${v.key}}}`}
            </Badge>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="text-center py-12 text-muted-foreground">Loading templates...</div>
      ) : (
        <div className="space-y-6">
          {grouped.map((g) => (
            <div key={g.value}>
              <h3 className="text-sm font-bold mb-2 text-muted-foreground uppercase tracking-wide">{g.label}</h3>
              {g.items.length === 0 ? (
                <div className="text-sm text-muted-foreground italic px-4 py-3 bg-muted/20 rounded-lg">No templates in this category.</div>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {g.items.map((t) => (
                    <div key={t.id} className="bg-card border border-border rounded-xl p-4 flex flex-col gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <p className="font-bold text-sm">{t.name}</p>
                          {t.is_default && <Badge variant="secondary" className="text-[10px] gap-0.5"><Star className="h-2.5 w-2.5" /> Default</Badge>}
                        </div>
                        <div className="flex gap-1">
                          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => duplicate(t)} title="Duplicate"><Copy className="h-3.5 w-3.5" /></Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEdit(t)} title="Edit"><Edit className="h-3.5 w-3.5" /></Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => remove(t)} title="Delete"><Trash2 className="h-3.5 w-3.5" /></Button>
                        </div>
                      </div>
                      <div className="text-xs text-muted-foreground whitespace-pre-wrap line-clamp-4 bg-muted/30 p-2 rounded">{t.body}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Editor Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Template" : "New Template"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Friendly Reminder" />
              </div>
              <div>
                <Label className="text-xs">Category</Label>
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm">
                  {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </div>
            </div>

            <div>
              <Label className="text-xs">Insert Variable</Label>
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {AVAILABLE_VARIABLES.map((v) => (
                  <button
                    key={v.key}
                    type="button"
                    onClick={() => insertVariable(v.key)}
                    className="px-2 py-1 rounded border border-border bg-background hover:bg-accent text-[11px] font-mono"
                    title={v.label}
                  >
                    {`{{${v.key}}}`}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <Label className="text-xs">Message Body</Label>
              <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={10} className="font-mono text-xs" />
            </div>

            {/* Live preview with sample data */}
            <div>
              <Label className="text-xs">Live Preview (with sample data)</Label>
              <div className="mt-1.5 p-3 bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-900 rounded-lg whitespace-pre-wrap text-sm">
                {renderTemplate(body, SAMPLE_VARS)}
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} className="rounded" />
              Make this the default for {CATEGORIES.find((c) => c.value === category)?.label}
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button onClick={save}>{editing ? "Save Changes" : "Create Template"}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default WhatsAppTemplatesPage;
