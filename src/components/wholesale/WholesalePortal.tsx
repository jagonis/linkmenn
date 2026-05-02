import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { 
  Search, ShoppingCart, Package, Plus, Minus, Trash2, 
  CheckCircle2, AlertCircle, ArrowRight, Pill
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

const WholesalePortal = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState<string | null>(null);

  // Customer info for the order
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");

  useEffect(() => {
    fetchProducts();
  }, []);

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
    if (!customerName || !customerPhone) {
      toast.error("Please provide your name and phone number");
      return;
    }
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
          customer_name: customerName,
          phone: customerPhone,
          address: customerAddress || "Wholesale Portal",
          total: total,
          status: "pending",
          payment_method: "cash", // Default for wholesale orders
          source: "online", // Mark as online so admin knows it came from portal
          notes: "Self-service Wholesale Order",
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
      setCustomerName("");
      setCustomerPhone("");
      setCustomerAddress("");
      toast.success("Order placed successfully!");
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (orderSuccess) {
    return (
      <WholesaleLayout title="Order Confirmed">
        <div className="flex flex-col items-center justify-center py-12 text-center space-y-6">
          <div className="h-20 w-20 bg-success/10 rounded-full flex items-center justify-center">
            <CheckCircle2 className="h-12 w-12 text-success" />
          </div>
          <div>
            <h2 className="text-2xl font-bold">Thank You!</h2>
            <p className="text-muted-foreground mt-2">Your wholesale order <span className="font-mono font-bold text-foreground">#{orderSuccess}</span> has been received.</p>
            <p className="text-sm text-muted-foreground">Our team will process it shortly and contact you.</p>
          </div>
          <Button onClick={() => setOrderSuccess(null)} className="gap-2">
            Place Another Order <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      </WholesaleLayout>
    );
  }

  return (
    <WholesaleLayout title="Wholesale Ordering">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-full pb-10">
        
        {/* Product Catalog */}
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
                    <p className="text-xs text-muted-foreground line-clamp-1 mb-1">{p.description || "No description"}</p>
                    <div className="flex items-center gap-2">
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
                    <Plus className="h-3.5 w-3.5 mr-1" /> Add to Order
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Order Summary & Cart */}
        <div className="lg:col-span-1">
          <div className="bg-card rounded-2xl border border-border shadow-xl p-5 sticky top-6 space-y-6">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <ShoppingCart className="h-5 w-5 text-primary" /> Your Order
              </h2>
              <Badge variant="outline" className="rounded-full">{cart.length} items</Badge>
            </div>

            <div className="max-h-[300px] overflow-auto space-y-3 pr-1">
              {cart.length === 0 ? (
                <div className="text-center py-10 text-muted-foreground flex flex-col items-center gap-2">
                  <Package className="h-8 w-8 opacity-20" />
                  <p className="text-sm italic">Add items from the list to start</p>
                </div>
              ) : cart.map(item => (
                <div key={item.product.id} className="flex gap-3 bg-muted/30 p-2 rounded-xl">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{item.product.name}</p>
                    <p className="text-xs text-muted-foreground">
                      UGX {(item.product.wholesale_price > 0 ? item.product.wholesale_price : item.product.price).toLocaleString()} / {item.product.unit}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button 
                      onClick={() => updateQty(item.product.id, -1)}
                      className="h-6 w-6 rounded-full bg-background border border-border flex items-center justify-center hover:bg-muted"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="text-sm font-bold w-4 text-center">{item.quantity}</span>
                    <button 
                      onClick={() => updateQty(item.product.id, 1)}
                      className="h-6 w-6 rounded-full bg-background border border-border flex items-center justify-center hover:bg-muted"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    <button 
                      onClick={() => removeFromCart(item.product.id)}
                      className="ml-1 text-destructive hover:scale-110 transition-transform"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {cart.length > 0 && (
              <div className="space-y-4 pt-2 border-t border-border">
                <div className="space-y-3">
                  <Input 
                    placeholder="Your Full Name *" 
                    value={customerName} 
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="bg-muted/30 border-none h-11"
                  />
                  <Input 
                    placeholder="Phone Number *" 
                    value={customerPhone} 
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="bg-muted/30 border-none h-11"
                  />
                  <Input 
                    placeholder="Delivery Address (Optional)" 
                    value={customerAddress} 
                    onChange={(e) => setCustomerAddress(e.target.value)}
                    className="bg-muted/30 border-none h-11"
                  />
                </div>

                <div className="flex justify-between items-center text-xl font-black pt-2">
                  <span>Total</span>
                  <span className="text-primary">UGX {total.toLocaleString()}</span>
                </div>

                <Button 
                  className="w-full h-14 text-lg font-bold rounded-xl shadow-lg shadow-primary/20 gap-2" 
                  disabled={submitting}
                  onClick={handleSubmitOrder}
                >
                  {submitting ? "Sending Order..." : "Confirm & Send Order"}
                  <ArrowRight className="h-5 w-5" />
                </Button>
                
                <div className="flex items-center gap-2 text-[10px] text-muted-foreground justify-center">
                  <AlertCircle className="h-3 w-3" />
                  <span>Your order will be sent to the admin for processing.</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </WholesaleLayout>
  );
};

export default WholesalePortal;
