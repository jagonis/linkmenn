import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { MessageCircle, Send, Settings, Calendar } from "lucide-react";
import { Link } from "react-router-dom";
import { renderTemplate, defaultDueDate, TemplateVariables } from "@/lib/whatsapp-template";
import { toast } from "sonner";

interface Template {
  id: string;
  name: string;
  category: string;
  body: string;
  is_default: boolean;
}

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Phone number to send to (digits only, with country code) */
  phone: string;
  /** Variables to substitute into the template */
  vars: TemplateVariables;
  /** Filter to a specific category (e.g. 'reminder' or 'statement') */
  category?: string;
  /** Customer ID for notification logging */
  customerId?: string;
  /** Title shown in the dialog */
  title?: string;
}

const SendWhatsAppDialog = ({ open, onOpenChange, phone, vars, category, customerId, title }: Props) => {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [editedBody, setEditedBody] = useState("");
  const [dueDate, setDueDate] = useState<string>(() => defaultDueDate(7));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!open) return;
    (async () => {
      setLoading(true);
      let query = supabase.from("whatsapp_templates").select("*").order("is_default", { ascending: false }).order("name");
      if (category) query = query.eq("category", category);
      const { data } = await query;
      const list = (data as Template[]) || [];
      setTemplates(list);
      const def = list.find((t) => t.is_default) || list[0];
      if (def) {
        setSelectedId(def.id);
        setEditedBody(def.body);
      }
      setLoading(false);
    })();
  }, [open, category]);

  const selectTemplate = (id: string) => {
    setSelectedId(id);
    const t = templates.find((x) => x.id === id);
    if (t) setEditedBody(t.body);
  };

  const finalVars: TemplateVariables = { ...vars, due_date: vars.due_date || dueDate };
  const preview = renderTemplate(editedBody, finalVars);

  const handleSend = async () => {
    const cleanPhone = phone.replace(/[^0-9]/g, "");
    if (!cleanPhone) {
      toast.error("Customer has no phone number on file");
      return;
    }
    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(preview)}`;
    window.open(url, "_blank");

    // Log to notifications
    const tpl = templates.find((t) => t.id === selectedId);
    await supabase.from("notifications").insert({
      type: "reminder",
      title: `WhatsApp ${category === "statement" ? "statement" : "reminder"} sent`,
      message: `${vars.customer_name || "Customer"} • Balance UGX ${Math.round(Number(vars.balance) || 0).toLocaleString()} • Template: ${tpl?.name || "Custom"}`,
      related_customer_id: customerId,
      metadata: { phone: cleanPhone, template_id: selectedId, template_name: tpl?.name, channel: "whatsapp" },
    });

    onOpenChange(false);
    toast.success("WhatsApp opened");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-green-600" />
            {title || "Send WhatsApp Message"}
          </DialogTitle>
          <DialogDescription>
            Pick a template, tweak the message, then send via WhatsApp.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">Loading templates...</div>
        ) : templates.length === 0 ? (
          <div className="py-8 text-center space-y-3">
            <p className="text-sm text-muted-foreground">No templates yet.</p>
            <Button asChild variant="outline" size="sm">
              <Link to="/admin?tab=whatsapp_templates">
                <Settings className="h-4 w-4 mr-1.5" /> Create your first template
              </Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Template picker */}
            <div>
              <Label className="text-xs">Template</Label>
              <div className="flex flex-wrap gap-2 mt-1.5">
                {templates.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => selectTemplate(t.id)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                      selectedId === t.id
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background hover:bg-accent border-border"
                    }`}
                  >
                    {t.name}
                    {t.is_default && <Badge variant="secondary" className="ml-1.5 text-[9px] px-1 py-0">Default</Badge>}
                  </button>
                ))}
              </div>
            </div>

            {/* Due date (only if reminder) */}
            {category === "reminder" && (
              <div>
                <Label className="text-xs flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5" /> Due Date
                </Label>
                <Input
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  placeholder="e.g. 30 May 2026"
                  className="mt-1.5"
                />
              </div>
            )}

            {/* Editable template body */}
            <div>
              <Label className="text-xs">Message Template (edit if needed)</Label>
              <Textarea
                value={editedBody}
                onChange={(e) => setEditedBody(e.target.value)}
                rows={8}
                className="mt-1.5 font-mono text-xs"
              />
              <p className="text-[10px] text-muted-foreground mt-1">
                Variables like <code className="bg-muted px-1 rounded">{"{{customer_name}}"}</code> are replaced automatically.
              </p>
            </div>

            {/* Preview */}
            <div>
              <Label className="text-xs">Preview (what will be sent)</Label>
              <div className="mt-1.5 p-3 bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-900 rounded-lg whitespace-pre-wrap text-sm">
                {preview}
              </div>
            </div>

            <div className="flex gap-2 justify-end pt-2 border-t">
              <Button variant="outline" asChild>
                <Link to="/admin?tab=whatsapp_templates">
                  <Settings className="h-4 w-4 mr-1.5" /> Manage Templates
                </Link>
              </Button>
              <Button onClick={handleSend} className="bg-green-600 hover:bg-green-700 gap-1.5">
                <Send className="h-4 w-4" /> Send via WhatsApp
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default SendWhatsAppDialog;
