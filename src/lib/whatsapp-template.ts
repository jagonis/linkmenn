/**
 * WhatsApp message template variable renderer.
 * Replaces {{variable}} placeholders in a template body with real values.
 */

export interface TemplateVariables {
  customer_name?: string;
  customer_phone?: string;
  balance?: number;
  total_purchases?: number;
  total_paid?: number;
  due_date?: string;
  last_order_id?: string;
  last_order_total?: number;
  date?: string;
  pharmacy_name?: string;
  pharmacy_phone?: string;
  [key: string]: string | number | undefined;
}

export const AVAILABLE_VARIABLES: { key: string; label: string; example: string }[] = [
  { key: "customer_name", label: "Customer Name", example: "John Doe" },
  { key: "customer_phone", label: "Customer Phone", example: "+256700000000" },
  { key: "balance", label: "Outstanding Balance", example: "150,000" },
  { key: "total_purchases", label: "Total Purchases", example: "500,000" },
  { key: "total_paid", label: "Total Paid", example: "350,000" },
  { key: "due_date", label: "Due Date", example: "30 May 2026" },
  { key: "last_order_id", label: "Last Order ID", example: "SV-A1B2C3D4" },
  { key: "last_order_total", label: "Last Order Total", example: "75,000" },
  { key: "date", label: "Today's Date", example: "1 May 2026" },
  { key: "pharmacy_name", label: "Pharmacy Name", example: "Maridallah Pharmacy LTD" },
  { key: "pharmacy_phone", label: "Pharmacy Phone", example: "+256 700 000000" },
];

const fmtNum = (n: number) => Math.round(n).toLocaleString();

import { POWERED_BY_LINE } from "./branding";

export function renderTemplate(body: string, vars: TemplateVariables): string {
  const rendered = body.replace(/\{\{\s*([a-zA-Z_]+)\s*\}\}/g, (_, key) => {
    const v = vars[key];
    if (v === undefined || v === null || v === "") return `[${key}]`;
    if (typeof v === "number") return fmtNum(v);
    return String(v);
  });
  // Always append branding footer to outbound messages
  if (rendered.includes(POWERED_BY_LINE)) return rendered;
  return `${rendered.trimEnd()}\n\n— ${POWERED_BY_LINE}`;
}

export function defaultDueDate(daysFromNow = 7): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  return d.toLocaleDateString("en-UG", { day: "numeric", month: "long", year: "numeric" });
}
