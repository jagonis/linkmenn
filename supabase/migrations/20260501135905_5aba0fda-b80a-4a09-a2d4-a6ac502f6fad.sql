CREATE TABLE IF NOT EXISTS public.whatsapp_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category text NOT NULL DEFAULT 'reminder',
  body text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.whatsapp_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins manage templates" ON public.whatsapp_templates
  FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Authenticated view templates" ON public.whatsapp_templates
  FOR SELECT TO authenticated USING (true);

CREATE TRIGGER update_whatsapp_templates_updated_at
  BEFORE UPDATE ON public.whatsapp_templates
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.whatsapp_templates (name, category, body, is_default) VALUES
('Friendly Reminder', 'reminder',
'Hello {{customer_name}},

This is a friendly reminder from *{{pharmacy_name}}*.

📅 Date: {{date}}
💰 Outstanding Balance: *UGX {{balance}}*
🧾 Last Order: {{last_order_id}} (UGX {{last_order_total}})
📆 Due: {{due_date}}

Kindly arrange to settle the balance at your earliest convenience.

Thank you for your continued trust!
{{pharmacy_name}}',
true),

('Final Notice', 'reminder',
'Dear {{customer_name}},

This is a *FINAL NOTICE* regarding your outstanding balance with {{pharmacy_name}}.

💰 Amount Due: *UGX {{balance}}*
📆 Original Due Date: {{due_date}}

Please clear this balance within 3 days to avoid suspension of credit privileges.

For any concerns, contact us immediately.

Regards,
{{pharmacy_name}}',
false),

('Account Statement', 'statement',
'Hello {{customer_name}},

📊 *Account Statement* — {{date}}

• Total Purchases: UGX {{total_purchases}}
• Total Paid: UGX {{total_paid}}
• Current Balance: *UGX {{balance}}*

Thank you for choosing {{pharmacy_name}}.',
true);