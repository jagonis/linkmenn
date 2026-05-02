import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { 
  Search, ShoppingCart, Package, Plus, Minus, Trash2, 
  CheckCircle2, AlertCircle, ArrowRight, Pill, Lock, 
  User, History, CreditCard, LogOut, Info
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import WholesaleLayout from "./WholesaleLayout";

interface Product {
  id: string;
  name: string;
  description: string | null;
  price: number;
  wholesale_price: number;
  unit: string;
  stock: number;
  image_url: string | null;
  unit_description: string | null;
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

const WholesalePortal = () => {
  const { slug } = useParams();
  const [wholesaler, setWholesaler] = useState<Wholesaler | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [pin, setPin] = useState("");
  const [verifying, setVerifying] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"shop" | "account">("shop");
  const [transactions, setTransactions] = useState<any[]>([]);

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
      return;
    }
    setWholesaler(data as Wholesaler);
  };

  const handleLogin = () => {
    if (!wholesaler) return;
    setVerifying(true);
    if (pin === (wholesaler.portal_pin || "0000")) {
      setIsAuthenticated(true);
      fetchProducts();
      fetchTransactions();
      toast.success(`Welcome back, ${wholesaler.customer_name}`);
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
      .select("id, name, description, price, wholesale_price, unit, stock, image_url, unit_description")
      .eq("is_active", true)
      .gt("stock", 0)
      .order("name");
    setProducts(data || []);
    setLoading(false);
  };

  const fetchTransactions = async () => {
    if (!wholesaler) return;
    const { data } = await supabase
      .from("credit_transactions")
      .select("*")
      .eq("customer_credit_id", wholesaler.id)
      .order("created_at", { ascending: false });
    setTransactions(data || []);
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
          payment_method: "credit", // Default to credit for wholesalers
          source: "online",
          notes: `Self-service Wholesale Order from ${wholesaler.customer_name}`,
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

      setOrderSuccess(order.id.slice(0, 8));
      setCart([]);
      toast.success("Order placed successfully!");
      fetchTransactions(); // Refresh history
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  // LOGIN SCREEN
  if (!isAuthenticated) {
    return (
      <WholesaleLayout title={wholesaler ? wholesaler.customer_name : "Portal Login"}>
        <div className="flex flex-col items-center justify-center min-h-[60vh] max-w-md mx-auto text-center space-y-8">
          <div className="h-20 w-20 bg-primary/10 rounded-3xl flex items-center justify-center rotate-3 shadow-inner">
            <Lock className="h-10 w-10 text-primary" />
          </div>
          <div>
            <h2 className="text-2xl font-bold">Account Access</h2>
            <p className="text-muted-foreground mt-2">Please enter your 4-digit PIN to access your wholesale dashboard.</p>
          </div>
          
          <div className="w-full space-y-4">
            <Input 
              type="password" 
              maxLength={4} 
              placeholder="0000" 
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              className="text-center text-3xl tracking-[1em] h-16 font-mono rounded-2xl"
              onKeyDown={(e) => e.key === "Enter" && handleLogin()}
            />
            <Button 
              className="w-full h-14 text-lg rounded-2xl shadow-lg" 
              onClick={handleLogin}
              disabled={verifying || pin.length < 4}
            >
              {verifying ? "Verifying..." : "Enter Portal"}
            </Button>
          </div>
          
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <Info className="h-3 w-3" /> Forgot your PIN? Contact the administrator.
          </p>
        </div>
      </WholesaleLayout>
    );
  }

  // SUCCESS SCREEN
  if (orderSuccess) {
    return (
      <WholesaleLayout title="Order Received">
        <div className="flex flex-col items-center justify-center py-12 text-center space-y-6">
          <div className="h-20 w-20 bg-success/10 rounded-full flex items-center justify-center">
            <CheckCircle2 className="h-12 w-12 text-success" />
          </div>
          <div>
            <h2 className="text-2xl font-bold">Order Received!</h2>
            <p className="text-muted-foreground mt-2">Hi {wholesaler?.customer_name}, your order <span className="font-mono font-bold text-foreground">#{orderSuccess}</span> has been sent.</p>
            <p className="text-sm text-muted-foreground">It has been added to your account statement.</p>
          </div>
          <div className="flex gap-3">
            <Button variant="outline" onClick={() => { setOrderSuccess(null); setActiveTab("account"); }}>
              View Statement
            </Button>
            <Button onClick={() => setOrderSuccess(null)} className="gap-2">
              Order More <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </WholesaleLayout>
    );
  }

  return (
    <WholesaleLayout title={wholesaler?.customer_name || "Wholesale Portal"}>
      <div className="flex flex-col h-full space-y-6">
        
        {/* Account Header / Balance Card */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 bg-gradient-to-br from-primary to-primary/80 rounded-2xl p-6 text-white shadow-xl relative overflow-hidden group">
            <div className="absolute -right-10 -bottom-10 opacity-10 group-hover:scale-110 transition-transform duration-500">
              <CreditCard className="h-48 w-48" />
            </div>
            <div className="relative z-10 flex justify-between items-start">
              <div>
                <p className="text-primary-foreground/80 text-sm font-medium">Current Outstanding Balance</p>
                <p className="text-4xl font-black mt-1">UGX {wholesaler?.credit_balance.toLocaleString()}</p>
                <div className="mt-4 flex gap-2">
                  <Badge className="bg-white/20 text-white border-none hover:bg-white/30 cursor-default">Wholesale Account</Badge>
                  <Badge className="bg-white/20 text-white border-none hover:bg-white/30 cursor-default">Active</Badge>
                </div>
              </div>
              <div className="text-right hidden sm:block">
                <p className="text-primary-foreground/80 text-xs">Total Orders Value</p>
                <p className="text-xl font-bold">UGX {wholesaler?.total_spent.toLocaleString()}</p>
              </div>
            </div>
          </div>
          
          <div className="flex flex-col gap-2">
            <button 
              onClick={() => setActiveTab("shop")}
              className={`flex-1 flex items-center justify-between px-5 rounded-2xl border transition-all ${activeTab === "shop" ? "bg-primary text-primary-foreground border-primary shadow-lg" : "bg-card border-border hover:bg-muted"}`}
            >
              <div className="flex items-center gap-3">
                <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${activeTab === "shop" ? "bg-white/20" : "bg-primary/10"}`}>
                  <ShoppingCart className={`h-5 w-5 ${activeTab === "shop" ? "text-white" : "text-primary"}`} />
                </div>
                <span className="font-bold">Order Now</span>
              </div>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button 
              onClick={() => setActiveTab("account")}
              className={`flex-1 flex items-center justify-between px-5 rounded-2xl border transition-all ${activeTab === "account" ? "bg-primary text-primary-foreground border-primary shadow-lg" : "bg-card border-border hover:bg-muted"}`}
            >
              <div className="flex items-center gap-3">
                <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${activeTab === "account" ? "bg-white/20" : "bg-primary/10"}`}>
                  <History className={`h-5 w-5 ${activeTab === "account" ? "text-white" : "text-primary"}`} />
                </div>
                <span className="font-bold">Statement</span>
              </div>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {activeTab === "shop" ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-full pb-10">
            {/* Shop Content (Product Grid) */}
            <div className="lg:col-span-2 space-y-4">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input 
                  placeholder="Search products..." 
                  value={search} 
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 h-12 text-lg rounded-xl border-border/50 shadow-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {loading ? (
                  <div className="col-span-full py-20 text-center text-muted-foreground">Loading products...</div>
                ) : filtered.length === 0 ? (
                  <div className="col-span-full py-20 text-center text-muted-foreground">No products found.</div>
                ) : filtered.map(p => (
                  <div key={p.id} className="bg-card rounded-xl border border-border/50 p-4 flex flex-col justify-between hover:shadow-md transition-all group">
                    <div className="flex gap-4">
                      <div className="h-20 w-20 rounded-lg bg-muted flex items-center justify-center shrink-0 overflow-hidden">
                        {p.image_url ? (
                          <img src={p.image_url} alt={p.name} className="w-full h-full object-cover" />
                        ) : (
                          <Pill className="h-8 w-8 text-muted-foreground/40" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-bold text-sm truncate">{p.name}</h3>
                        <div className="flex items-center gap-2 mt-1">
                          <Badge variant="secondary" className="text-[10px]">{p.unit}</Badge>
                          <span className="text-xs text-muted-foreground">{p.stock} in stock</span>
                        </div>
                      </div>
                    </div>
                    
                    <div className="mt-4 flex items-center justify-between">
                      <div className="text-primary font-bold">
                        UGX {(p.wholesale_price > 0 ? p.wholesale_price : p.price).toLocaleString()}
                      </div>
                      <Button 
                        size="sm" 
                        variant="outline" 
                        onClick={() => addToCart(p)}
                        className="rounded-lg h-8 px-2.5 text-xs hover:bg-primary hover:text-white transition-colors"
                      >
                        <Plus className="h-3.5 w-3.5 mr-1" /> Add
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Cart Summary */}
            <div className="lg:col-span-1">
              <div className="bg-card rounded-2xl border border-border shadow-xl p-5 sticky top-6 space-y-6">
                <div className="flex items-center justify-between border-b border-border pb-4">
                  <h2 className="text-lg font-bold flex items-center gap-2">
                    <ShoppingCart className="h-5 w-5 text-primary" /> Cart
                  </h2>
                  <Badge variant="outline" className="rounded-full">{cart.length} items</Badge>
                </div>

                <div className="max-h-[300px] overflow-auto space-y-2">
                  {cart.length === 0 ? (
                    <div className="text-center py-10 text-muted-foreground flex flex-col items-center gap-2">
                      <Package className="h-8 w-8 opacity-20" />
                      <p className="text-sm italic">Add items to order</p>
                    </div>
                  ) : cart.map(item => (
                    <div key={item.product.id} className="flex gap-3 bg-muted/30 p-2 rounded-xl">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{item.product.name}</p>
                        <p className="text-xs text-muted-foreground">
                          UGX {(item.product.wholesale_price > 0 ? item.product.wholesale_price : item.product.price).toLocaleString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button onClick={() => updateQty(item.product.id, -1)} className="h-5 w-5 rounded-full bg-background border border-border flex items-center justify-center hover:bg-muted"><Minus className="h-2 w-2" /></button>
                        <span className="text-xs font-bold w-4 text-center">{item.quantity}</span>
                        <button onClick={() => updateQty(item.product.id, 1)} className="h-5 w-5 rounded-full bg-background border border-border flex items-center justify-center hover:bg-muted"><Plus className="h-2 w-2" /></button>
                      </div>
                    </div>
                  ))}
                </div>

                {cart.length > 0 && (
                  <div className="space-y-4 pt-2 border-t border-border">
                    <div className="flex justify-between items-center text-xl font-black">
                      <span>Total</span>
                      <span className="text-primary">UGX {total.toLocaleString()}</span>
                    </div>
                    <Button className="w-full h-14 text-lg font-bold rounded-xl shadow-lg gap-2" disabled={submitting} onClick={handleSubmitOrder}>
                      {submitting ? "Sending..." : "Confirm Order"}
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Statement Content (Transaction History) */
          <div className="bg-card rounded-2xl border border-border overflow-hidden shadow-sm">
            <div className="p-5 border-b border-border bg-muted/20 flex justify-between items-center">
              <div>
                <h3 className="font-bold text-lg">Transaction History</h3>
                <p className="text-xs text-muted-foreground">Showing your recent orders and payments</p>
              </div>
              <Button variant="outline" size="sm" onClick={fetchTransactions} className="h-8 gap-1.5">
                Refresh History
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-muted/30 text-left">
                    <th className="px-6 py-4 font-semibold">Date</th>
                    <th className="px-6 py-4 font-semibold">Type</th>
                    <th className="px-6 py-4 font-semibold">Description</th>
                    <th className="px-6 py-4 font-semibold text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {transactions.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-6 py-20 text-center text-muted-foreground">No transactions recorded yet.</td>
                    </tr>
                  ) : transactions.map((t) => (
                    <tr key={t.id} className="hover:bg-muted/20 transition-colors">
                      <td className="px-6 py-4 text-muted-foreground">
                        {new Date(t.created_at).toLocaleDateString("en-UG", { day: "numeric", month: "short", year: "numeric" })}
                      </td>
                      <td className="px-6 py-4">
                        <Badge variant={t.type === "purchase" ? "secondary" : "default"} className={t.type === "purchase" ? "bg-amber-100 text-amber-700 hover:bg-amber-100 border-none" : "bg-green-100 text-green-700 hover:bg-green-100 border-none"}>
                          {t.type === "purchase" ? "Purchase" : "Payment"}
                        </Badge>
                      </td>
                      <td className="px-6 py-4 font-medium max-w-[300px] truncate">{t.description}</td>
                      <td className={`px-6 py-4 text-right font-bold ${t.type === "purchase" ? "text-foreground" : "text-success"}`}>
                        {t.type === "purchase" ? "" : "-"} UGX {Number(t.amount).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </WholesaleLayout>
  );
};

export default WholesalePortal;
