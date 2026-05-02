import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { 
  Search, ShoppingCart, Package, Plus, Minus, Trash2, 
  CheckCircle2, AlertCircle, ArrowRight, Pill, Lock, 
  User, History, CreditCard, LogOut, Info, Receipt, 
  Truck, Clock, Bell, Wallet, MessageSquare, X, Smartphone, 
  FileQuestion, Send
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import WholesaleLayout from "./WholesaleLayout";
import { normalizeUgPhone } from "@/lib/phone";

interface Product {
  id: string;
  name: string;
  description: string | null;
  price: number;
  wholesale_price: number;
  unit: string;
  stock: number;
  image_url: string | null;
}

interface CartItem {
  product: Product;
  quantity: number;
}

interface Wholesaler {
  id: string;
  customer_name: string;
  customer_phone: string;
  credit_balance: number;
  total_spent: number;
  portal_pin: string;
}

interface Notification {
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

const WholesalePortal = () => {
  const { slug } = useParams();
  const [wholesaler, setWholesaler] = useState<Wholesaler | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [pin, setPin] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"shop" | "orders" | "statement">("shop");
  const [transactions, setTransactions] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "credit" | "mobile_money">("cash");

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<any | null>(null);
  const [showMarketing, setShowMarketing] = useState(false);

  // Product Request State
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [requestItemName, setRequestItemName] = useState("");
  const [requestQty, setRequestQty] = useState("");

  useEffect(() => {
    if (slug) {
      fetchWholesaler();
    }
  }, [slug]);

  const fetchWholesaler = async () => {
    const { data, error } = await supabase
      .from("customer_credits")
      .select("*")
      .eq("portal_slug", slug)
      .maybeSingle();
    
    if (error || !data) {
      toast.error("Wholesale link invalid or expired.");
      setIsCheckingAuth(false);
      return;
    }
    const w = data as Wholesaler;
    setWholesaler(w);

    // Check if we have a saved session for this portal
    const savedPin = localStorage.getItem(`wholesale_auth_${slug}`);
    if (savedPin && savedPin === (w.portal_pin || "0000")) {
      setIsAuthenticated(true);
      // Initiate all data fetches immediately
      fetchProducts();
      fetchTransactions(w.id);
      fetchOrders(w.customer_phone);
      fetchNotifications(w.id);
    }
    setIsCheckingAuth(false);
  };

  const handleLogin = () => {
    if (!wholesaler) return;
    setVerifying(true);
    const correctPin = wholesaler.portal_pin || "0000";
    if (pin === correctPin) {
      // Save session permanently
      localStorage.setItem(`wholesale_auth_${slug}`, pin);
      setIsAuthenticated(true);
      fetchProducts();
      fetchTransactions(wholesaler.id);
      fetchOrders(wholesaler.customer_phone);
      fetchNotifications(wholesaler.id);
      toast.success(`Welcome back, ${wholesaler.customer_name}`);
      setTimeout(() => setShowMarketing(true), 1500);
    } else {
      toast.error("Incorrect PIN. Please try again.");
      setPin("");
    }
    setVerifying(false);
  };

  const fetchProducts = async () => {
    setLoading(true);
    const { data } = await supabase
      .from("medicines")
      .select("id, name, description, price, wholesale_price, unit, stock, image_url")
      .eq("is_active", true)
      .gt("stock", 0)
      .order("name");
    setProducts(data || []);
    setLoading(false);
  };

  const fetchTransactions = async (id?: string) => {
    const targetId = id || wholesaler?.id;
    if (!targetId) return;
    const { data } = await supabase
      .from("credit_transactions")
      .select("*")
      .eq("customer_credit_id", targetId)
      .order("created_at", { ascending: false });
    setTransactions(data || []);
  };

  const fetchOrders = async (phone?: string) => {
    const targetPhone = phone || wholesaler?.customer_phone;
    if (!targetPhone) return;
    const normalized = normalizeUgPhone(targetPhone);
    
    const { data } = await supabase
      .from("orders")
      .select(`
        *,
        order_items(
          *,
          medicines(name)
        )
      `)
      .or(`phone.eq.${targetPhone},phone.eq.${normalized}`)
      .order("created_at", { ascending: false });
    setOrders(data || []);
  };

  const fetchNotifications = async (id?: string) => {
    const targetId = id || wholesaler?.id;
    if (!targetId) return;
    const { data } = await supabase
      .from("portal_notifications")
      .select("*")
      .eq("wholesaler_id", targetId)
      .order("created_at", { ascending: false });
    setNotifications(data || []);
  };

  const handleLogout = () => {
    localStorage.removeItem(`wholesale_auth_${slug}`);
    setIsAuthenticated(false);
    setPin("");
    toast.info("You have been logged out securely.");
  };

  const markNotificationsRead = async () => {
    if (!wholesaler || notifications.filter(n => !n.is_read).length === 0) return;
    await supabase
      .from("portal_notifications")
      .update({ is_read: true })
      .eq("wholesaler_id", wholesaler.id);
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
  };

  const submitProductRequest = async () => {
    if (!wholesaler || !requestItemName) return;
    setSubmitting(true);
    const { error } = await supabase.from("product_requests").insert({
      wholesaler_id: wholesaler.id,
      item_name: requestItemName,
      quantity: requestQty,
    });
    
    if (error) toast.error("Failed to send request.");
    else {
      toast.success("Request sent to admin!");
      setShowRequestModal(false);
      setRequestItemName("");
      setRequestQty("");
    }
    setSubmitting(false);
  };

  const filtered = products.filter(p => 
    p.name.toLowerCase().includes(search.toLowerCase()) ||
    (p.description || "").toLowerCase().includes(search.toLowerCase())
  );

  const addToCart = (product: Product) => {
    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      if (existing) {
        return prev.map(item => 
          item.product.id === product.id 
            ? { ...item, quantity: item.quantity + 1 } 
            : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    toast.success(`${product.name} added to cart`);
  };

  const updateQty = (id: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.product.id === id) {
        const newQty = Math.max(1, item.quantity + delta);
        return { ...item, quantity: newQty };
      }
      return item;
    }));
  };

  const removeFromCart = (id: string) => {
    setCart(prev => prev.filter(item => item.product.id !== id));
  };

  const total = cart.reduce((sum, item) => {
    const price = item.product.wholesale_price > 0 ? item.product.wholesale_price : item.product.price;
    return sum + (price * item.quantity);
  }, 0);

  const handleSubmitOrder = async () => {
    if (!wholesaler) return;
    if (cart.length === 0) {
      toast.error("Your cart is empty");
      return;
    }

    setSubmitting(true);
    try {
      // 1. Create order
      const { data: order, error: orderErr } = await supabase
        .from("orders")
        .insert({
          customer_name: wholesaler.customer_name,
          phone: wholesaler.customer_phone,
          address: "Wholesale Portal",
          total: total,
          status: "pending",
          payment_method: paymentMethod,
          source: "online",
          notes: `Wholesale Portal Order | Payment: ${paymentMethod}`,
        } as any)
        .select()
        .single();

      if (orderErr) throw orderErr;

      // 2. Create order items
      const orderItems = cart.map(item => ({
        order_id: order.id,
        product_id: item.product.id,
        quantity: item.quantity,
        unit_price: item.product.wholesale_price > 0 ? item.product.wholesale_price : item.product.price,
      }));

      const { error: itemsErr } = await supabase.from("order_items").insert(orderItems as any);
      if (itemsErr) throw itemsErr;

      // 3. If credit, update customer credit account
      if (paymentMethod === "credit") {
        const newSpent = (wholesaler.total_spent || 0) + total;
        const newBalance = (wholesaler.credit_balance || 0) + total;

        await supabase.from("customer_credits").update({
          total_spent: newSpent,
          credit_balance: newBalance,
        } as any).eq("id", wholesaler.id);

        await supabase.from("credit_transactions").insert({
          customer_credit_id: wholesaler.id,
          type: "purchase",
          amount: total,
          description: `Portal Purchase #${order.id.slice(0, 8)}`,
          order_id: order.id,
        });
        
        setWholesaler({ ...wholesaler, total_spent: newSpent, credit_balance: newBalance });
      }

      setOrderSuccess(order.id.slice(0, 8));
      setCart([]);
      toast.success("Order placed successfully!");
      fetchTransactions();
      fetchOrders();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "pending": return <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200">Pending</Badge>;
      case "dispatched": return <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">Dispatched</Badge>;
      case "delivered": return <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">Delivered</Badge>;
      case "cancelled": return <Badge variant="destructive">Cancelled</Badge>;
      default: return <Badge variant="outline">{status}</Badge>;
    }
  };

  const unreadCount = notifications.filter(n => !n.is_read).length;

  // LOGIN SCREEN
  if (isCheckingAuth) {
    return (
      <WholesaleLayout title="Loading Portal...">
        <div className="flex flex-col items-center justify-center min-h-[60vh] space-y-4">
          <div className="h-12 w-12 border-4 border-primary border-t-transparent rounded-full animate-spin"></div>
          <p className="text-muted-foreground animate-pulse">Verifying secure link...</p>
        </div>
      </WholesaleLayout>
    );
  }

  if (!isAuthenticated) {
    return (
      <WholesaleLayout title={wholesaler ? wholesaler.customer_name : "Portal Login"}>
        <div className="flex flex-col items-center justify-center min-h-[60vh] max-w-md mx-auto text-center space-y-8">
          <div className="h-20 w-20 bg-primary/10 rounded-3xl flex items-center justify-center rotate-3 shadow-inner">
            <Lock className="h-10 w-10 text-primary" />
          </div>
          <div>
            <h2 className="text-2xl font-bold">Secure Wholesale Login</h2>
            <p className="text-muted-foreground mt-2">Enter your 4-digit PIN to access your account dashboard and ordering portal.</p>
          </div>
          <div className="w-full space-y-4">
            <Input type="password" maxLength={4} placeholder="0000" value={pin} onChange={(e) => setPin(e.target.value)} className="text-center text-3xl tracking-[1em] h-16 font-mono rounded-2xl" onKeyDown={(e) => e.key === "Enter" && handleLogin()} />
            <Button className="w-full h-14 text-lg rounded-2xl shadow-lg" onClick={handleLogin} disabled={verifying || pin.length < 4}>{verifying ? "Verifying..." : "Access My Dashboard"}</Button>
          </div>
        </div>
      </WholesaleLayout>
    );
  }

  return (
    <WholesaleLayout title={wholesaler?.customer_name || "Wholesale Portal"}>
      <div className="flex flex-col h-full space-y-6">
        
        {/* Header with Notifications */}
        <div className="flex items-center justify-between gap-4">
          <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-2xl p-4 flex items-center gap-4 text-blue-800 dark:text-blue-300 flex-1">
            <div className="h-10 w-10 rounded-full bg-blue-100 dark:bg-blue-900/50 flex items-center justify-center shrink-0"><Bell className="h-5 w-5" /></div>
            <div className="flex-1"><p className="text-sm font-bold">Portal Live</p><p className="text-xs">Manage your wholesale relationship efficiently from this dashboard.</p></div>
          </div>
          
          <div className="relative flex items-center gap-2">
            <button 
              onClick={() => { setShowNotifications(!showNotifications); markNotificationsRead(); }}
              className={`h-14 w-14 rounded-2xl flex items-center justify-center border transition-all ${unreadCount > 0 ? "bg-primary text-white border-primary shadow-lg shadow-primary/20 animate-pulse" : "bg-card border-border hover:bg-muted text-muted-foreground"}`}
            >
              <Bell className="h-6 w-6" />
              {unreadCount > 0 && <span className="absolute -top-1 -right-1 h-5 w-5 bg-destructive text-white rounded-full text-[10px] flex items-center justify-center border-2 border-background">{unreadCount}</span>}
            </button>
            
            <button 
              onClick={handleLogout}
              className="h-14 w-14 rounded-2xl flex items-center justify-center border border-border bg-card hover:bg-destructive/10 hover:text-destructive transition-all text-muted-foreground"
              title="Secure Logout"
            >
              <LogOut className="h-6 w-6" />
            </button>
            
            {showNotifications && (
              <div className="absolute right-0 mt-3 w-[300px] bg-card border border-border rounded-2xl shadow-2xl z-50 overflow-hidden animate-in slide-in-from-top-2">
                <div className="p-4 border-b border-border bg-muted/20 flex justify-between items-center">
                  <h4 className="font-bold text-sm">Notifications</h4>
                  <button onClick={() => setShowNotifications(false)}><X className="h-4 w-4" /></button>
                </div>
                <div className="max-h-[350px] overflow-auto divide-y divide-border">
                  {notifications.length === 0 ? <p className="text-center py-8 text-xs text-muted-foreground italic">No new notifications</p> : notifications.map(n => (
                    <div key={n.id} className={`p-4 hover:bg-muted/30 transition-colors ${!n.is_read ? "bg-primary/5" : ""}`}>
                      <p className="text-xs font-bold">{n.title}</p>
                      <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">{n.message}</p>
                      <p className="text-[9px] text-muted-foreground mt-2">{new Date(n.created_at).toLocaleString()}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Account Header / Stats */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="md:col-span-2 bg-gradient-to-br from-primary to-primary/80 rounded-2xl p-6 text-white shadow-xl relative overflow-hidden group">
            <div className="absolute -right-10 -bottom-10 opacity-10 group-hover:scale-110 transition-transform duration-500"><CreditCard className="h-48 w-48" /></div>
            <div className="relative z-10">
              <p className="text-primary-foreground/80 text-sm font-medium">Outstanding Balance</p>
              <p className="text-4xl font-black mt-1">UGX {wholesaler?.credit_balance.toLocaleString()}</p>
              <div className="mt-4 flex gap-2">
                <Badge className="bg-white/20 text-white border-none">Wholesale Account</Badge>
                <Badge className="bg-green-400 text-green-950 border-none">Verified</Badge>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-1 gap-2 md:col-span-1">
            <button onClick={() => setActiveTab("shop")} className={`flex items-center justify-between px-4 py-3 rounded-2xl border transition-all ${activeTab === "shop" ? "bg-primary text-white border-primary shadow-lg" : "bg-card border-border hover:bg-muted"}`}>
              <div className="flex items-center gap-3"><ShoppingCart className="h-5 w-5" /> <span className="font-bold text-sm">Shop</span></div>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button onClick={() => setActiveTab("orders")} className={`flex items-center justify-between px-4 py-3 rounded-2xl border transition-all ${activeTab === "orders" ? "bg-primary text-white border-primary shadow-lg" : "bg-card border-border hover:bg-muted"}`}>
              <div className="flex items-center gap-3"><Truck className="h-5 w-5" /> <span className="font-bold text-sm">My Orders</span></div>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
          <div className="md:col-span-1">
            <button onClick={() => setActiveTab("statement")} className={`w-full h-full flex items-center justify-between px-4 py-3 rounded-2xl border transition-all ${activeTab === "statement" ? "bg-primary text-white border-primary shadow-lg" : "bg-card border-border hover:bg-muted"}`}>
              <div className="flex items-center gap-3"><History className="h-5 w-5" /> <span className="font-bold text-sm">Statement</span></div>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {activeTab === "shop" ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-full pb-10">
            {/* Catalog */}
            <div className="lg:col-span-2 space-y-4">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Search catalog..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 h-12 rounded-xl shadow-sm" />
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {loading ? <div className="col-span-full py-20 text-center">Loading...</div> : 
                 filtered.length === 0 ? (
                   <div className="col-span-full bg-card rounded-3xl border-2 border-dashed border-border p-12 text-center space-y-6 animate-in fade-in zoom-in duration-300">
                      <div className="h-20 w-20 bg-muted rounded-full flex items-center justify-center mx-auto text-muted-foreground"><FileQuestion className="h-10 w-10" /></div>
                      <div>
                        <h3 className="text-xl font-bold italic">Can't find what you're looking for?</h3>
                        <p className="text-sm text-muted-foreground mt-2 max-w-sm mx-auto">It might be in our store but not listed on the portal yet. Request it below and we will add it to your order.</p>
                      </div>
                      <Button onClick={() => setShowRequestModal(true)} variant="outline" className="h-12 px-8 rounded-xl border-primary text-primary hover:bg-primary hover:text-white transition-all shadow-md shadow-primary/5">
                        Request Item Now
                      </Button>
                   </div>
                 ) : filtered.map(p => (
                  <div key={p.id} className="bg-card rounded-xl border border-border/50 p-4 flex flex-col justify-between hover:shadow-md transition-all group">
                    <div className="flex gap-4">
                      <div className="h-16 w-16 rounded-lg bg-muted flex items-center justify-center shrink-0 overflow-hidden">
                        {p.image_url ? <img src={p.image_url} alt={p.name} className="w-full h-full object-cover" /> : <Pill className="h-8 w-8 text-muted-foreground/40" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-bold text-sm truncate">{p.name}</h3>
                        <Badge variant="secondary" className="text-[10px] mt-1">{p.unit}</Badge>
                      </div>
                    </div>
                    <div className="mt-4 flex items-center justify-between">
                      <div className="text-primary font-bold">UGX {(p.wholesale_price > 0 ? p.wholesale_price : p.price).toLocaleString()}</div>
                      <Button size="sm" variant="outline" onClick={() => addToCart(p)} className="h-8 px-3 text-xs"><Plus className="h-3.5 w-3.5 mr-1" /> Add</Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Checkout */}
            <div className="lg:col-span-1">
              <div className="bg-card rounded-2xl border border-border shadow-xl p-5 sticky top-6 space-y-5">
                <h2 className="text-lg font-bold flex items-center gap-2 border-b border-border pb-4"><ShoppingCart className="h-5 w-5 text-primary" /> Checkout</h2>
                <div className="max-h-[250px] overflow-auto space-y-2">
                  {cart.length === 0 ? <p className="text-center py-8 text-muted-foreground text-sm italic">Cart is empty</p> : cart.map(item => (
                    <div key={item.product.id} className="flex gap-3 bg-muted/30 p-2 rounded-xl">
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium truncate">{item.product.name}</p>
                        <p className="text-[10px] text-muted-foreground">UGX {(item.product.wholesale_price > 0 ? item.product.wholesale_price : item.product.price).toLocaleString()}</p>
                      </div>
                      <div className="flex items-center gap-1.5"><button onClick={() => updateQty(item.product.id, -1)} className="h-5 w-5 rounded-full bg-background border border-border flex items-center justify-center"><Minus className="h-2 w-2" /></button><span className="text-xs font-bold w-4 text-center">{item.quantity}</span><button onClick={() => updateQty(item.product.id, 1)} className="h-5 w-5 rounded-full bg-background border border-border flex items-center justify-center"><Plus className="h-2 w-2" /></button></div>
                    </div>
                  ))}
                </div>

                {cart.length > 0 && (
                  <div className="space-y-4 pt-2 border-t border-border">
                    <div className="space-y-2">
                      <p className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider">Payment Method</p>
                      <div className="grid grid-cols-3 gap-2">
                        <button onClick={() => setPaymentMethod("cash")} className={`text-[10px] py-2 rounded-lg border transition-all ${paymentMethod === "cash" ? "bg-primary text-white border-primary" : "bg-card border-border"}`}>Cash</button>
                        <button onClick={() => setPaymentMethod("mobile_money")} className={`text-[10px] py-2 rounded-lg border transition-all ${paymentMethod === "mobile_money" ? "bg-primary text-white border-primary" : "bg-card border-border"}`}>MoMo</button>
                        <button onClick={() => setPaymentMethod("credit")} className={`text-[10px] py-2 rounded-lg border transition-all ${paymentMethod === "credit" ? "bg-primary text-white border-primary" : "bg-card border-border"}`}>Credit</button>
                      </div>
                    </div>
                    <div className="flex justify-between items-center text-xl font-black"><span>Total</span><span className="text-primary">UGX {total.toLocaleString()}</span></div>
                    <Button className="w-full h-14 text-lg font-bold rounded-xl shadow-lg gap-2" disabled={submitting} onClick={handleSubmitOrder}>{submitting ? "Processing..." : "Place Order"}</Button>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : activeTab === "orders" ? (
          <div className="bg-card rounded-2xl border border-border overflow-hidden">
            <div className="p-5 border-b border-border bg-muted/20"><h3 className="font-bold text-lg">My Orders</h3><p className="text-xs text-muted-foreground">Track status and view receipts</p></div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-muted/30"><tr><th className="px-6 py-4">Order ID</th><th className="px-6 py-4">Date</th><th className="px-6 py-4">Total</th><th className="px-6 py-4">Status</th><th className="px-6 py-4 text-right">Action</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {orders.length === 0 ? <tr><td colSpan={5} className="px-6 py-12 text-center text-muted-foreground">No orders yet</td></tr> : orders.map(o => (
                    <tr key={o.id} className="hover:bg-muted/10 group">
                      <td className="px-6 py-4">
                        <div className="font-mono text-xs">#{o.id.slice(0, 8)}</div>
                        <div className="text-[10px] text-muted-foreground">{new Date(o.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                      </td>
                      <td className="px-6 py-4 text-xs text-muted-foreground">{new Date(o.created_at).toLocaleDateString()}</td>
                      <td className="px-6 py-4">
                        <div className="font-bold">UGX {o.total.toLocaleString()}</div>
                        {(() => {
                          const balMatch = o.notes?.match(/\[Opening Bal: ([\d.-]+)\]/);
                          if (balMatch) {
                            const open = Number(balMatch[1]);
                            const close = open + (o.payment_method === 'credit' ? o.total : 0);
                            return <div className="text-[9px] text-primary font-medium mt-0.5">Bal: {open.toLocaleString()} → {close.toLocaleString()}</div>;
                          }
                          return null;
                        })()}
                      </td>
                      <td className="px-6 py-4">{getStatusBadge(o.status)}</td>
                      <td className="px-6 py-4 text-right"><Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs rounded-lg" onClick={() => setSelectedReceipt(o)}><Receipt className="h-3.5 w-3.5" /> Receipt</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="bg-card rounded-2xl border border-border overflow-hidden">
            <div className="p-6 border-b border-border bg-primary/5 flex justify-between items-center">
              <div><h3 className="font-black text-xl">Account Statement</h3><p className="text-xs text-muted-foreground">Financial summary of your account</p></div>
              <div className="text-right">
                <p className="text-[10px] text-muted-foreground uppercase font-bold">Balance Due</p>
                <p className="text-xl font-black text-primary">UGX {wholesaler?.credit_balance.toLocaleString()}</p>
              </div>
            </div>
            <div className="p-4 bg-muted/20 border-b border-border flex justify-between items-center">
               <div className="text-xs font-bold text-muted-foreground flex items-center gap-2"><Clock className="h-3 w-3" /> Statement Period: Lifetime</div>
               <div className="text-xs font-black bg-white dark:bg-black px-3 py-1.5 rounded-lg border border-border shadow-sm">Opening Balance: <span className="text-primary">UGX 0</span></div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/10 text-left border-b border-border"><tr className="text-[10px] uppercase tracking-wider text-muted-foreground"><th className="px-6 py-3">Date</th><th className="px-6 py-3">Reference</th><th className="px-6 py-3">Description</th><th className="px-6 py-3 text-right">Debit (+)</th><th className="px-6 py-3 text-right">Credit (-)</th></tr></thead>
                <tbody className="divide-y divide-border">
                  {transactions.map(t => (
                    <tr key={t.id} className="hover:bg-muted/5">
                      <td className="px-6 py-4 text-xs text-muted-foreground">{new Date(t.created_at).toLocaleDateString()}</td>
                      <td className="px-6 py-4 font-mono text-[10px]">#{t.id.slice(0, 8)}</td>
                      <td className="px-6 py-4 font-medium">{t.description}</td>
                      <td className="px-6 py-4 text-right font-bold text-destructive">{t.type === "purchase" ? `UGX ${t.amount.toLocaleString()}` : "—"}</td>
                      <td className="px-6 py-4 text-right font-bold text-primary">{t.type === "payment" ? `UGX ${t.amount.toLocaleString()}` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="p-6 bg-primary/5 border-t border-border flex flex-col items-end space-y-1">
              <p className="text-sm font-bold">Total Closing Balance</p>
              <p className="text-3xl font-black text-primary underline underline-offset-4 decoration-primary/30">UGX {wholesaler?.credit_balance.toLocaleString()}</p>
            </div>
          </div>
        )}

        {/* Product Request Modal */}
        {showRequestModal && (
          <div className="fixed inset-0 bg-black/50 z-[110] flex items-center justify-center p-4 overflow-auto backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-background rounded-[2rem] w-full max-w-sm shadow-2xl overflow-hidden border border-border">
              <div className="p-6 bg-primary/5 border-b border-border flex justify-between items-center">
                <h3 className="font-bold flex items-center gap-2 text-primary"><FileQuestion className="h-5 w-5" /> Request Item</h3>
                <button onClick={() => setShowRequestModal(false)}><X className="h-4 w-4" /></button>
              </div>
              <div className="p-6 space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase text-muted-foreground ml-1">Item Name / Description</label>
                  <Input placeholder="e.g. Panadol Tabs 1x10" value={requestItemName} onChange={(e) => setRequestItemName(e.target.value)} className="h-12 rounded-xl" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold uppercase text-muted-foreground ml-1">Quantity Requested</label>
                  <Input placeholder="e.g. 5 boxes" value={requestQty} onChange={(e) => setRequestQty(e.target.value)} className="h-12 rounded-xl" />
                </div>
                <Button className="w-full h-14 rounded-xl font-bold gap-2 shadow-lg shadow-primary/20" disabled={submitting || !requestItemName} onClick={submitProductRequest}>
                  <Send className="h-4 w-4" /> {submitting ? "Sending..." : "Submit Request"}
                </Button>
                <p className="text-[10px] text-center text-muted-foreground">Admin will review and update you via notifications.</p>
              </div>
            </div>
          </div>
        )}

        {/* Marketing Modal */}
        {showMarketing && (
          <div className="fixed inset-0 bg-black/70 backdrop-blur-md z-[100] flex items-center justify-center p-4 animate-in fade-in duration-500">
            <div className="bg-card border-2 border-primary/20 rounded-[2.5rem] w-full max-w-lg shadow-2xl relative overflow-hidden group">
              <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-primary via-blue-500 to-primary" />
              <button onClick={() => setShowMarketing(false)} className="absolute top-6 right-6 h-10 w-10 rounded-full bg-muted/50 flex items-center justify-center hover:bg-destructive hover:text-white transition-all z-10"><X className="h-5 w-5" /></button>
              <div className="p-8 md:p-12 space-y-8">
                <div className="flex flex-col items-center text-center space-y-4">
                  <div className="h-20 w-20 bg-primary/10 rounded-[2rem] flex items-center justify-center rotate-6 group-hover:rotate-12 transition-transform duration-500 shadow-inner"><Smartphone className="h-10 w-10 text-primary" /></div>
                  <div>
                    <Badge className="mb-2 bg-primary/10 text-primary border-none hover:bg-primary/20">Custom Solutions</Badge>
                    <h2 className="text-3xl font-black tracking-tight leading-tight">Want a custom system like this?</h2>
                    <p className="text-muted-foreground mt-3 text-lg">We build powerful, professional management systems tailored for your business.</p>
                  </div>
                </div>
                <div className="bg-muted/30 rounded-3xl p-6 space-y-4 border border-border/50">
                  <div className="flex items-center gap-4">
                    <div className="h-12 w-12 bg-background rounded-2xl flex items-center justify-center shadow-sm"><User className="h-6 w-6 text-primary" /></div>
                    <div><p className="text-[10px] font-bold uppercase text-muted-foreground">Developer</p><p className="font-bold text-lg">TennaHub Technologies Ltd</p></div>
                  </div>
                  <Button className="w-full h-16 text-xl font-bold rounded-2xl gap-3 shadow-xl shadow-primary/20" onClick={() => window.open("tel:+256745368426", "_self")}><MessageSquare className="h-6 w-6" /> Contact Us Now</Button>
                </div>
                <div className="text-center"><p className="text-sm font-medium text-muted-foreground">Call/WhatsApp: <span className="text-foreground font-black">+256 745 368 426</span></p></div>
              </div>
            </div>
          </div>
        )}

        {/* Receipt Modal */}
        {selectedReceipt && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[120] flex items-center justify-center p-4 overflow-auto animate-in fade-in duration-200">
            <div className="bg-white dark:bg-slate-900 rounded-[2.5rem] w-full max-w-md shadow-2xl p-8 relative border border-border">
              <button onClick={() => setSelectedReceipt(null)} className="absolute top-6 right-6 h-10 w-10 rounded-full bg-muted/50 flex items-center justify-center hover:bg-destructive hover:text-white transition-all"><X className="h-5 w-5" /></button>
              
              <div className="text-center space-y-4 border-b border-dashed border-border pb-6">
                 <div className="h-14 w-14 bg-primary/10 rounded-2xl flex items-center justify-center mx-auto text-primary"><Receipt className="h-7 w-7" /></div>
                 <div>
                   <h2 className="text-2xl font-black">Digital Receipt</h2>
                   <p className="text-xs text-muted-foreground font-mono">Order #{selectedReceipt.id.slice(0, 8).toUpperCase()}</p>
                 </div>
              </div>

              <div className="py-6 space-y-4">
                <div className="grid grid-cols-2 gap-y-3">
                  <div className="text-xs"><span className="text-muted-foreground block mb-0.5">Date & Time</span><span className="font-bold">{new Date(selectedReceipt.created_at).toLocaleString()}</span></div>
                  <div className="text-xs text-right"><span className="text-muted-foreground block mb-0.5">Payment Method</span><Badge variant="secondary" className="uppercase text-[9px] font-bold">{selectedReceipt.payment_method}</Badge></div>
                  
                  {(() => {
                    const balMatch = selectedReceipt.notes?.match(/\[Opening Bal: ([\d.-]+)\]/);
                    if (balMatch) {
                      const open = Number(balMatch[1]);
                      const close = open + (selectedReceipt.payment_method === 'credit' ? selectedReceipt.total : 0);
                      return (
                        <>
                          <div className="text-xs"><span className="text-muted-foreground block mb-0.5">Opening Balance</span><span className="font-bold">UGX {open.toLocaleString()}</span></div>
                          <div className="text-xs text-right"><span className="text-muted-foreground block mb-0.5">Closing Balance</span><span className="font-bold text-primary">UGX {close.toLocaleString()}</span></div>
                        </>
                      );
                    }
                    return null;
                  })()}
                </div>

                <div className="space-y-3 mt-4">
                  <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest border-b border-border pb-1">Items Summary</p>
                  <div className="space-y-2 max-h-[200px] overflow-auto pr-2">
                    {selectedReceipt.order_items?.map((item: any) => (
                      <div key={item.id} className="flex justify-between text-xs items-start">
                        <span className="flex-1 mr-4 font-medium">{item.quantity}x {item.medicines?.name}</span>
                        <span className="font-bold whitespace-nowrap">UGX {(item.unit_price * item.quantity).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="border-t-2 border-dashed border-border pt-6 flex justify-between items-center">
                <span className="text-lg font-black uppercase tracking-tight">Total Payable</span>
                <span className="text-3xl font-black text-primary">UGX {selectedReceipt.total.toLocaleString()}</span>
              </div>

              {selectedReceipt.notes && !selectedReceipt.notes.includes('[') && (
                <div className="mt-4 p-3 bg-muted/30 rounded-xl text-[10px] text-muted-foreground italic">
                  Note: {selectedReceipt.notes}
                </div>
              )}

              <div className="mt-8 text-center space-y-2">
                <p className="text-[10px] font-bold text-muted-foreground uppercase">Maridallah Pharmacy LTD</p>
                <p className="text-[9px] text-muted-foreground/60 tracking-wider">System Powered by TennaHub Technologies Ltd</p>
              </div>

              <Button className="w-full mt-6 h-12 rounded-xl shadow-lg" onClick={() => window.print()}>Download PDF Receipt</Button>
            </div>
          </div>
        )}
      </div>
    </WholesaleLayout>
  );
};

export default WholesalePortal;
