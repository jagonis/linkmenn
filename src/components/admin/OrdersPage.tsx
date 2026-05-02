import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Eye, CheckCircle, Truck, Clock, Search, Package, Trash2, Printer, Edit3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter
} from "@/components/ui/dialog";
import { normalizeUgPhone } from "@/lib/phone";
import { useBusinessSettings } from "@/hooks/useBusinessSettings";

interface Order {
  id: string;
  customer_name: string;
  phone: string;
  district: string;
  address: string;
  total: number;
  status: string;
  payment_method: string;
  payment_phone: string | null;
  notes: string | null;
  created_at: string;
  source: string | null;
  order_items: { quantity: number; unit_price: number; product_id: string; products?: { name: string; unit?: string } }[];
}

const STATUS_FLOW = ["pending", "processing", "dispatched", "delivered"];
const DISTRICTS = ["Kampala", "Wakiso", "Mukono", "Jinja", "Mbarara", "Gulu", "Lira", "Mbale", "Fort Portal", "Masaka", "Entebbe", "Arua", "Soroti", "Kabale"];

const statusColor = (s: string) => {
  switch (s) {
    case "pending": return "bg-warning/10 text-warning";
    case "processing": return "bg-primary/10 text-primary";
    case "dispatched": return "bg-accent text-accent-foreground";
    case "delivered": return "bg-success/10 text-success";
    default: return "bg-muted text-muted-foreground";
  }
};

const OrdersPage = () => {
  const settings = useBusinessSettings();
  const [orders, setOrders] = useState<Order[]>([]);
  const [products, setProducts] = useState<Record<string, { name: string; unit?: string }>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [selected, setSelected] = useState<Order | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ customer_name: "", phone: "", district: "", address: "", payment_phone: "", notes: "" });

  const fetchOrders = async () => {
    setLoading(true);
    const [{ data: orderRows }, { data: prods }] = await Promise.all([
      supabase
        .from("orders")
        .select("*, order_items(quantity, unit_price, product_id)")
        .order("created_at", { ascending: false }),
      supabase.from("medicines").select("id, name, unit"),
    ]);
    const prodMap: Record<string, { name: string; unit?: string }> = {};
    (prods || []).forEach((p: any) => { prodMap[p.id] = { name: p.name, unit: p.unit }; });
    setProducts(prodMap);
    setOrders((orderRows || []) as Order[]);
    setLoading(false);
  };

  useEffect(() => { fetchOrders(); }, []);

  // Temporary fix for specific historical orders incorrectly labeled as 'cash'
  useEffect(() => {
    const fixSpecificOrders = async () => {
      const idsToFix = ["27089377", "aa7afc37", "4166ea37"];
      let fixedAny = false;
      for (const pid of idsToFix) {
        const { data } = await supabase.from("orders")
          .select("id, payment_method")
          .ilike("id", `${pid}%`)
          .maybeSingle();
        
        if (data && (data.payment_method === "cash" || !data.payment_method)) {
          await supabase.from("orders").update({ payment_method: "credit" } as any).eq("id", data.id);
          fixedAny = true;
        }
      }
      if (fixedAny) fetchOrders();
    };
    fixSpecificOrders();
  }, []);

  const updateStatus = async (id: string, newStatus: string) => {
    const { error } = await supabase.from("orders").update({ status: newStatus }).eq("id", id);
    if (error) { toast.error(error.message); return; }
    toast.success(`Order updated to ${newStatus}`);
    fetchOrders();
    if (selected?.id === id) setSelected({ ...selected, status: newStatus });
  };

  const nextStatus = (current: string) => {
    const idx = STATUS_FLOW.indexOf(current);
    return idx >= 0 && idx < STATUS_FLOW.length - 1 ? STATUS_FLOW[idx + 1] : null;
  };

  const filtered = orders.filter((o) => {
    const isPOS = o.source === "pos";
    const matchSearch = (o.customer_name || "").toLowerCase().includes(search.toLowerCase()) ||
      o.id.toLowerCase().includes(search.toLowerCase()) ||
      (o.phone || "").includes(search);
    const matchStatus = !filterStatus || o.status === filterStatus;
    return matchSearch && matchStatus;
  });

  const openDetail = (o: Order) => {
    setSelected(o);
    setDetailOpen(true);
  };

  const openEdit = (o: Order) => {
    setSelected(o);
    setEditForm({
      customer_name: o.customer_name || "",
      phone: o.phone || "",
      district: o.district || "Kampala",
      address: o.address || "",
      payment_phone: o.payment_phone || "",
      notes: o.notes || "",
    });
    setEditOpen(true);
  };

  const saveEdit = async () => {
    if (!selected) return;
    const payload = {
      customer_name: editForm.customer_name,
      phone: normalizeUgPhone(editForm.phone),
      district: editForm.district,
      address: editForm.address,
      payment_phone: editForm.payment_phone ? normalizeUgPhone(editForm.payment_phone) : null,
      notes: editForm.notes || null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from("orders").update(payload as any).eq("id", selected.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Customer details updated");
    setEditOpen(false);
    fetchOrders();
  };

  const deleteOrder = async (o: Order) => {
    if (!confirm(`Delete order #${o.id.slice(0, 8)} for ${o.customer_name}? Stock will be restored and ledger entries reversed.`)) return;
    try {
      // Restore stock
      for (const item of o.order_items || []) {
        if (item.product_id) {
          const { data: prod } = await supabase.from("medicines").select("stock").eq("id", item.product_id).maybeSingle();
          if (prod) await supabase.from("medicines").update({ stock: ((prod as any).stock || 0) + item.quantity } as any).eq("id", item.product_id);
        }
      }
      // Reverse customer credit aggregates
      const { data: saleTxns } = await supabase
        .from("credit_transactions")
        .select("customer_credit_id, type, amount")
        .eq("order_id", o.id);
      const txnsByCustomer: Record<string, { purchase: number; payment: number }> = {};
      (saleTxns || []).forEach((t: any) => {
        const cid = t.customer_credit_id as string;
        if (!cid) return;
        if (!txnsByCustomer[cid]) txnsByCustomer[cid] = { purchase: 0, payment: 0 };
        const amt = Number(t.amount) || 0;
        if (t.type === "purchase") txnsByCustomer[cid].purchase += amt;
        else txnsByCustomer[cid].payment += amt;
      });
      for (const [cid, sums] of Object.entries(txnsByCustomer)) {
        const { data: cc } = await supabase.from("customer_credits").select("total_spent, total_paid, credit_balance, total_purchases").eq("id", cid).maybeSingle();
        if (cc) {
          await supabase.from("customer_credits").update({
            total_spent: Math.max(0, Number((cc as any).total_spent || 0) - sums.purchase),
            total_paid: Math.max(0, Number((cc as any).total_paid || 0) - sums.payment),
            credit_balance: Math.max(0, Number((cc as any).credit_balance || 0) - (sums.purchase - sums.payment)),
            total_purchases: Math.max(0, Number((cc as any).total_purchases || 0) - 1),
          } as any).eq("id", cid);
        }
      }
      await supabase.from("order_prescriptions").delete().eq("order_id", o.id);
      await supabase.from("order_items").delete().eq("order_id", o.id);
      await supabase.from("credit_transactions").delete().eq("order_id", o.id);
      const { data: vouchers } = await supabase.from("journals").select("id").eq("reference_id", o.id);
      const voucherIds = (vouchers || []).map((v: any) => v.id);
      if (voucherIds.length) {
        await supabase.from("journal_lines").delete().in("journal_id", voucherIds);
        await supabase.from("voucher_items").delete().in("voucher_id", voucherIds);
        await supabase.from("journals").delete().in("id", voucherIds);
      }
      await supabase.from("orders").delete().eq("id", o.id);
      await supabase.from("notifications").insert({
        type: "info",
        title: "Order deleted",
        message: `Order #${o.id.slice(0, 8)} for ${o.customer_name} (UGX ${Number(o.total).toLocaleString()}) was deleted and stock restored.`,
      });
      toast.success(`Order #${o.id.slice(0, 8)} deleted, stock restored`);
      setDetailOpen(false);
      fetchOrders();
    } catch (err: any) {
      toast.error(err.message || "Failed to delete order");
    }
  };

  const printReceipt = (o: Order) => {
    const orderDate = new Date(o.created_at);
    const payLabel = o.payment_method === "cash" ? "💵 Cash" : o.payment_method === "mobile_money" ? "📱 Mobile Money" : o.payment_method === "credit" ? "📝 Credit" : o.payment_method;

    const customerPhone = (o.phone || "").replace(/[^0-9]/g, "");
    const itemLines = (o.order_items || []).map(item => {
      const prod = products[item.product_id];
      const name = prod?.name || "Item";
      const unit = prod?.unit || "unit";
      return `<div class="item-row"><span class="item-name">${name}</span><span class="item-qty">${item.quantity} ${unit}${item.quantity > 1 ? "s" : ""}</span><span class="item-unit-price">@ UGX ${item.unit_price.toLocaleString()}/${unit}</span><span class="item-price">UGX ${(item.unit_price * item.quantity).toLocaleString()}</span></div>`;
    }).join("");

    const whatsappMsg = encodeURIComponent(
      `Hi ${o.customer_name}, here's your order receipt from ${settings.businessName}:\n\nOrder: #${o.id.slice(0, 8)}\nDate: ${orderDate.toLocaleString()}\nStatus: ${o.status}\n\nItems:\n${(o.order_items || []).map(i => `• ${products[i.product_id]?.name || "Item"} ×${i.quantity} — UGX ${(i.unit_price * i.quantity).toLocaleString()}`).join("\n")}\n\nTotal: UGX ${o.total.toLocaleString()}\nPayment: ${payLabel}\n\n${settings.footerNote}\n\n— System Powered by TennaHub Technologies Limited · +256745368426`
    );
    const whatsappUrl = `https://wa.me/${customerPhone}?text=${whatsappMsg}`;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(whatsappUrl)}`;

    const html = `<html><head><title>Order Receipt</title>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap" rel="stylesheet">
      <style>
        @page { size: ${settings.paperWidth} auto; margin: 4mm; }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: 'Inter', sans-serif; font-size: ${settings.fontSize}; padding: 14px; color: #000; line-height: 1.6; font-weight: 700; }
        .header { padding: 0 0 14px 0; border-bottom: 1px dashed #ccc; margin: -14px -14px 14px -14px; text-align: center; background: #fff; }
        .header-logo { width: 100%; max-height: 220px; object-fit: contain; display: block; padding: 6px 0; }
        .meta { margin-bottom: 14px; font-size: 12px; border-bottom: 1px dashed #ccc; padding-bottom: 10px; }
        .meta-row { display: flex; padding: 2px 0; }
        .meta-label { color: #000; font-weight: 700; margin-right: 4px; }
        .meta-value { font-weight: 900; color: #000; }
        .items-header { display: flex; justify-content: space-between; font-size: 11px; font-weight: 900; text-transform: uppercase; padding: 8px 0; border-bottom: 1px dashed #000; }
        .item-row { display: flex; justify-content: space-between; padding: 7px 0; border-bottom: 1px solid #333; font-size: 12px; }
        .item-name { flex: 1; font-weight: 800; }
        .item-qty { width: 70px; text-align: center; font-weight: 800; }
        .item-unit-price { width: 110px; text-align: right; font-weight: 700; font-size: 11px; }
        .item-price { width: 90px; text-align: right; font-weight: 900; }
        .total-section { border-top: 1px dashed #000; padding: 12px 0; margin: 14px 0; display: flex; justify-content: space-between; }
        .total-label { font-size: 14px; font-weight: 900; }
        .total-value { font-size: 18px; font-weight: 900; }
        .qr-section { text-align: center; padding: 14px 0; border-top: 2px dashed #ccc; }
        .qr-section p { font-size: 9px; color: #888; margin-top: 6px; }
        .footer { text-align: center; padding-top: 14px; border-top: 1px dashed #000; }
        .footer p { font-size: 11px; font-weight: 800; }
        .footer .powered { margin-top: 6px; font-size: 9px; color: #333; }
        @media print { .no-print { display: none !important; } }
      </style></head><body>
        <div class="header">
          ${settings.logoUrl ? `<img class="header-logo" src="${settings.logoUrl}" alt="${settings.businessName}" />` : `<h1 style="font-size:20px;font-weight:900;">${settings.businessName}</h1>`}
        </div>
        <div class="meta">
          <div class="meta-row"><span class="meta-label">Order</span><span class="meta-value">#${o.id.slice(0, 8).toUpperCase()}</span></div>
          <div class="meta-row"><span class="meta-label">Customer</span><span class="meta-value">${o.customer_name}</span></div>
          <div class="meta-row"><span class="meta-label">Phone</span><span class="meta-value">${o.phone || "—"}</span></div>
          <div class="meta-row"><span class="meta-label">District</span><span class="meta-value">${o.district || "—"}</span></div>
          <div class="meta-row"><span class="meta-label">Address</span><span class="meta-value">${o.address || "—"}</span></div>
          <div class="meta-row"><span class="meta-label">Date</span><span class="meta-value">${orderDate.toLocaleString("en-UG", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span></div>
          <div class="meta-row"><span class="meta-label">Status</span><span class="meta-value">${o.status.toUpperCase()}</span></div>
          <div class="meta-row"><span class="meta-label">Payment</span><span class="meta-value">${payLabel}</span></div>
        </div>
        <div class="items-header"><span style="flex:1">Item</span><span style="width:70px;text-align:center">Qty</span><span style="width:110px;text-align:right">Unit Price</span><span style="width:90px;text-align:right">Amount</span></div>
        ${itemLines}
        <div class="total-section">
          <span class="total-label">TOTAL</span>
          <span class="total-value">UGX ${o.total.toLocaleString()}</span>
        </div>
        ${o.notes ? `<p style="font-size:11px;font-weight:700;margin-bottom:10px;">📝 ${o.notes}</p>` : ""}
        <div class="qr-section">
          <img src="${qrUrl}" alt="QR Code" width="110" height="110" />
          <p>Scan to open receipt on WhatsApp</p>
        </div>
        <div class="footer">
          <p>${settings.footerNote}</p>
          <p class="powered">Printed ${new Date().toLocaleString()} — System Powered by TennaHub Technologies Limited · +256745368426</p>
        </div>
      </body></html>`;

    const win = window.open("", "_blank", "width=420,height=700");
    if (win) {
      win.document.write(html);
      win.document.close();
      setTimeout(() => win.print(), 500);
    }
  };

  return (
    <div className="space-y-6">
      {/* Status summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {STATUS_FLOW.map((s) => (
          <div
            key={s}
            onClick={() => setFilterStatus(filterStatus === s ? "" : s)}
            className={`bg-card rounded-xl border border-border p-4 cursor-pointer transition-colors ${filterStatus === s ? "ring-2 ring-primary" : ""}`}
          >
            <p className="text-sm text-muted-foreground capitalize">{s}</p>
            <p className="text-2xl font-bold">{orders.filter(o => o.status === s).length}</p>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="flex gap-3 items-center">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search orders..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        {filterStatus && (
          <Button variant="ghost" size="sm" onClick={() => setFilterStatus("")}>Clear filter</Button>
        )}
      </div>

      {/* Order Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <p className="col-span-full text-center py-8 text-muted-foreground">Loading...</p>
        ) : filtered.length === 0 ? (
          <p className="col-span-full text-center py-8 text-muted-foreground">No orders found</p>
        ) : filtered.map((o) => (
          <div key={o.id} className="bg-card rounded-xl border border-border p-4 hover:shadow-md transition-shadow cursor-pointer" onClick={() => openDetail(o)}>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-mono text-muted-foreground">#{o.id.slice(0, 8)}</span>
              <span className={`text-xs font-medium px-2 py-1 rounded-full ${statusColor(o.status)}`}>{o.status}</span>
            </div>
            <div className="space-y-2">
              <div>
                <p className="font-medium text-sm">{o.customer_name}</p>
                <p className="text-xs text-muted-foreground">{o.phone} · {o.district}</p>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">
                  {o.order_items.reduce((a, i) => a + i.quantity, 0)} items · {o.payment_method === "mobile_money" ? "MoMo" : o.payment_method === "credit" ? "Credit" : "COD"}
                  {o.source === "pos" && " · POS"}
                </span>
                <span className="text-sm font-bold text-primary">UGX {o.total.toLocaleString()}</span>
              </div>
              <p className="text-[10px] text-muted-foreground">{new Date(o.created_at).toLocaleDateString("en-UG", { day: "numeric", month: "short", year: "numeric" })}</p>
            </div>
            <div className="flex gap-2 mt-3">
              {nextStatus(o.status) && (
                <Button variant="outline" size="sm" className="flex-1 text-xs" onClick={(e) => { e.stopPropagation(); updateStatus(o.id, nextStatus(o.status)!); }}>
                  {nextStatus(o.status) === "processing" && <CheckCircle className="h-3 w-3 mr-1" />}
                  {nextStatus(o.status) === "dispatched" && <Truck className="h-3 w-3 mr-1" />}
                  {nextStatus(o.status) === "delivered" && <Package className="h-3 w-3 mr-1" />}
                  Move to {nextStatus(o.status)}
                </Button>
              )}
              <Button variant="outline" size="sm" className="px-2" onClick={(e) => { e.stopPropagation(); printReceipt(o); }} title="Print receipt">
                <Printer className="h-3.5 w-3.5" />
              </Button>
              <Button variant="outline" size="sm" className="px-2" onClick={(e) => { e.stopPropagation(); openEdit(o); }} title="Edit customer">
                <Edit3 className="h-3.5 w-3.5" />
              </Button>
              <Button variant="outline" size="sm" className="px-2 text-destructive hover:text-destructive" onClick={(e) => { e.stopPropagation(); deleteOrder(o); }} title="Delete order">
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        ))}
      </div>

      {/* Order Detail Dialog */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Order Details</DialogTitle>
          </DialogHeader>
          {selected && (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div><p className="text-muted-foreground text-xs">Customer</p><p className="font-medium">{selected.customer_name}</p></div>
                <div><p className="text-muted-foreground text-xs">Phone</p><p className="font-medium">{selected.phone}</p></div>
                <div><p className="text-muted-foreground text-xs">District</p><p className="font-medium">{selected.district}</p></div>
                <div><p className="text-muted-foreground text-xs">Payment</p><p className="font-medium">{selected.payment_method === "mobile_money" ? "Mobile Money" : selected.payment_method === "credit" ? "Credit" : "COD"}</p></div>
              </div>
              <div><p className="text-muted-foreground text-xs">Address</p><p>{selected.address}</p></div>
              {selected.notes && <div><p className="text-muted-foreground text-xs">Notes</p><p>{selected.notes}</p></div>}
              <div className="border-t border-border pt-3">
                <p className="font-medium mb-2">Items</p>
                {selected.order_items.map((item, i) => (
                  <div key={i} className="flex justify-between py-1">
                    <span>{products[item.product_id]?.name || "Product"} × {item.quantity}</span>
                    <span className="font-medium">UGX {(item.unit_price * item.quantity).toLocaleString()}</span>
                  </div>
                ))}
                <div className="border-t border-border pt-2 mt-2 flex justify-between font-bold">
                  <span>Total</span>
                  <span>UGX {selected.total.toLocaleString()}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <Button variant="outline" className="gap-2" onClick={() => printReceipt(selected)}>
                  <Printer className="h-4 w-4" /> Print
                </Button>
                <Button variant="outline" className="gap-2" onClick={() => { setDetailOpen(false); openEdit(selected); }}>
                  <Edit3 className="h-4 w-4" /> Edit Customer
                </Button>
              </div>
              {nextStatus(selected.status) && (
                <Button className="w-full gap-2" onClick={() => updateStatus(selected.id, nextStatus(selected.status)!)}>
                  Move to {nextStatus(selected.status)}
                </Button>
              )}
              <Button variant="destructive" className="w-full gap-2" onClick={() => deleteOrder(selected)}>
                <Trash2 className="h-4 w-4" /> Delete Order
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Customer Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Customer Details</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label className="text-xs">Customer Name</Label>
              <Input value={editForm.customer_name} onChange={(e) => setEditForm({ ...editForm, customer_name: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">Phone (auto-formats to +256)</Label>
              <Input
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                onBlur={(e) => setEditForm({ ...editForm, phone: normalizeUgPhone(e.target.value) })}
                placeholder="+256 7XX XXX XXX"
              />
            </div>
            <div>
              <Label className="text-xs">District</Label>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={editForm.district} onChange={(e) => setEditForm({ ...editForm, district: e.target.value })}>
                {DISTRICTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <Label className="text-xs">Address</Label>
              <Input value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">Payment Phone (Mobile Money)</Label>
              <Input
                value={editForm.payment_phone}
                onChange={(e) => setEditForm({ ...editForm, payment_phone: e.target.value })}
                onBlur={(e) => setEditForm({ ...editForm, payment_phone: e.target.value ? normalizeUgPhone(e.target.value) : "" })}
                placeholder="+256 7XX XXX XXX"
              />
            </div>
            <div>
              <Label className="text-xs">Notes</Label>
              <Input value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button onClick={saveEdit}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default OrdersPage;
