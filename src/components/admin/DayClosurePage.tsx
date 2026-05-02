import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { 
  Lock, Unlock, Wallet, Landmark, Smartphone, 
  RefreshCcw, Save, AlertCircle, TrendingUp, TrendingDown 
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

const DayClosurePage = () => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [stats, setStats] = useState({
    opening: 0,
    sales: 0,
    momoSales: 0,
    receivables: 0,
    expenses: 0,
    expected: 0
  });
  
  const [actualCash, setActualCash] = useState("");
  const [allocations, setAllocations] = useState({
    bank: "",
    momo: "",
    drawer: ""
  });
  const [notes, setNotes] = useState("");
  const [isClosed, setIsClosed] = useState(false);

  const fetchDailyData = async () => {
    setLoading(true);
    const today = new Date().toLocaleDateString('en-CA');
    
    // 1. Get Opening Balance (Closing from yesterday)
    const { data: lastClosure } = await supabase
      .from("day_closures")
      .select("actual_cash, cash_drawer_allocation")
      .lt("closure_date", today)
      .order("closure_date", { ascending: false })
      .limit(1)
      .maybeSingle();

    // 2. Get Today's Closure status
    const { data: todayClosure } = await supabase
      .from("day_closures")
      .select("*")
      .eq("closure_date", today)
      .maybeSingle();

    if (todayClosure) {
      setIsClosed(true);
      setStats({
        opening: Number(todayClosure.opening_balance),
        sales: Number(todayClosure.sales_cash),
        momoSales: 0, // Not stored in closure record currently
        receivables: Number(todayClosure.receivables_collected),
        expenses: Number(todayClosure.expenses_paid),
        expected: Number(todayClosure.expected_cash)
      });
      setActualCash(todayClosure.actual_cash.toString());
      setAllocations({
        bank: todayClosure.bank_allocation.toString(),
        momo: todayClosure.momo_allocation.toString(),
        drawer: todayClosure.cash_drawer_allocation.toString()
      });
      setNotes(todayClosure.notes || "");
      setLoading(false);
      return;
    }

    // 3. Calculate Today's Transactions
    const startOfDay = new Date().setHours(0,0,0,0);
    const startIso = new Date(startOfDay).toISOString();

    const [
      { data: cashSales },
      { data: momoSalesData },
      { data: creditPayments },
      { data: todayExpenses }
    ] = await Promise.all([
      supabase.from("orders").select("total").ilike("payment_method", "cash").gte("created_at", startIso),
      supabase.from("orders").select("total").eq("payment_method", "mobile_money").gte("created_at", startIso),
      supabase.from("credit_transactions").select("amount").eq("type", "payment").is("order_id", null).gte("created_at", startIso),
      supabase.from("journal_lines").select("debit").eq("account_type", "expense").gte("created_at", startIso)
    ]);

    const totalSales = (cashSales || []).reduce((s, o) => s + Number(o.total), 0);
    const totalMomo = (momoSalesData || []).reduce((s, o) => s + Number(o.total), 0);
    const totalRec = (creditPayments || []).reduce((s, o) => s + Number(o.amount), 0);
    const totalExp = (todayExpenses || []).reduce((s, o) => s + Number(o.debit), 0);
    const opening = Number(lastClosure?.cash_drawer_allocation || 0);

    setStats({
      opening,
      sales: totalSales,
      momoSales: totalMomo,
      receivables: totalRec,
      expenses: totalExp,
      expected: (opening + totalSales + totalRec) - totalExp
    });
    setLoading(false);
  };

  useEffect(() => { fetchDailyData(); }, []);

  const handleSaveClosure = async () => {
    const actual = Number(actualCash) || 0;
    const bank = Number(allocations.bank) || 0;
    const momo = Number(allocations.momo) || 0;
    const drawer = Number(allocations.drawer) || 0;

    if (bank + momo + drawer !== actual) {
      toast.error("Allocation total must equal actual cash on hand");
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.from("day_closures").insert({
        closure_date: new Date().toLocaleDateString('en-CA'),
        opening_balance: stats.opening,
        sales_cash: stats.sales,
        receivables_collected: stats.receivables,
        expenses_paid: stats.expenses,
        expected_cash: stats.expected,
        actual_cash: actual,
        variance: actual - stats.expected,
        bank_allocation: bank,
        momo_allocation: momo,
        cash_drawer_allocation: drawer,
        notes
      } as any);

      if (error) throw error;
      toast.success("Day closure saved and books balanced!");
      setIsClosed(true);
    } catch (err: any) {
      toast.error(err.message || "Failed to save closure");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="p-8 text-center">Calculating daily totals...</div>;

  return (
    <div className="space-y-6">
      <div className="mb-4">
        <h2 className="text-xl font-bold">Day Closure & Reconciliation</h2>
        <p className="text-xs text-muted-foreground">Close your books for the day and allocate funds</p>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Statistics Column */}
        <div className="lg:col-span-2 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Card className="bg-muted/30 border-dashed">
              <CardHeader className="pb-2"><CardTitle className="text-sm">Opening Balance (Drawer)</CardTitle></CardHeader>
              <CardContent className="text-xl font-bold">UGX {stats.opening.toLocaleString()}</CardContent>
            </Card>
            <Card className="bg-primary/5 border-primary/20">
              <CardHeader className="pb-2 text-primary font-bold"><CardTitle className="text-sm flex items-center gap-2"><TrendingUp className="h-4 w-4" /> Today's Cash Sales</CardTitle></CardHeader>
              <CardContent>
                <div className="text-xl font-black">UGX {stats.sales.toLocaleString()}</div>
                {stats.momoSales > 0 && (
                  <p className="text-[10px] text-muted-foreground mt-1">
                    + UGX {stats.momoSales.toLocaleString()} via Mobile Money (separate)
                  </p>
                )}
              </CardContent>
            </Card>
            <Card className="bg-green-50 dark:bg-green-950/20 border-green-200">
              <CardHeader className="pb-2 text-green-700 font-bold"><CardTitle className="text-sm">Receivables Collected</CardTitle></CardHeader>
              <CardContent className="text-xl font-black">UGX {stats.receivables.toLocaleString()}</CardContent>
            </Card>
            <Card className="bg-red-50 dark:bg-red-950/20 border-red-200">
              <CardHeader className="pb-2 text-red-700 font-bold"><CardTitle className="text-sm flex items-center gap-2"><TrendingDown className="h-4 w-4" /> Today's Expenses</CardTitle></CardHeader>
              <CardContent className="text-xl font-black">UGX {stats.expenses.toLocaleString()}</CardContent>
            </Card>
          </div>

          <div className="bg-card border-2 border-primary rounded-2xl p-6 relative overflow-hidden">
             <div className="absolute top-0 right-0 p-4 opacity-5"><RefreshCcw className="h-24 w-24" /></div>
             <p className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Expected Cash in Drawer</p>
             <h2 className="text-4xl font-black mt-2">UGX {stats.expected.toLocaleString()}</h2>
             <p className="text-xs text-muted-foreground mt-2">Formula: (Opening + Sales + Collected) - Expenses</p>
          </div>

          <Card>
            <CardHeader><CardTitle className="text-base flex items-center gap-2"><AlertCircle className="h-4 w-4" /> Variance Analysis</CardTitle></CardHeader>
            <CardContent>
              <div className="flex items-center justify-between p-4 rounded-xl bg-muted/50 border border-border">
                <div>
                  <p className="text-xs text-muted-foreground">Variance (Difference)</p>
                  <p className={`text-xl font-bold ${(Number(actualCash) - stats.expected) === 0 ? "" : (Number(actualCash) - stats.expected) > 0 ? "text-green-600" : "text-destructive"}`}>
                    UGX {(Number(actualCash) - stats.expected).toLocaleString()}
                  </p>
                </div>
                <Badge variant={(Number(actualCash) - stats.expected) === 0 ? "default" : "destructive"}>
                  {(Number(actualCash) - stats.expected) === 0 ? "Perfectly Balanced" : "Discrepancy Found"}
                </Badge>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Action Column */}
        <div className="space-y-6">
          <Card className={isClosed ? "border-green-500 bg-green-50/10" : "border-primary"}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-lg">Closure Details</CardTitle>
              {isClosed ? <Lock className="h-5 w-5 text-green-500" /> : <Unlock className="h-5 w-5 text-primary" />}
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-bold flex items-center gap-2"><Wallet className="h-4 w-4" /> Actual Cash on Hand</label>
                <Input 
                  type="number" 
                  placeholder="Count your physical cash..." 
                  value={actualCash} 
                  onChange={e => setActualCash(e.target.value)} 
                  disabled={isClosed}
                  className="h-12 text-lg font-bold"
                />
              </div>

              <div className="border-t border-border pt-4 space-y-4">
                <p className="text-xs font-bold text-muted-foreground uppercase">Fund Allocation</p>
                
                <div className="space-y-2">
                  <label className="text-xs font-medium flex items-center gap-2"><Landmark className="h-3.5 w-3.5" /> Deposit to Bank</label>
                  <Input type="number" value={allocations.bank} onChange={e => setAllocations(prev => ({ ...prev, bank: e.target.value }))} disabled={isClosed} />
                </div>
                
                <div className="space-y-2">
                  <label className="text-xs font-medium flex items-center gap-2"><Smartphone className="h-3.5 w-3.5" /> Deposit to Mobile Money</label>
                  <Input type="number" value={allocations.momo} onChange={e => setAllocations(prev => ({ ...prev, momo: e.target.value }))} disabled={isClosed} />
                </div>
                
                <div className="space-y-2">
                  <label className="text-xs font-medium flex items-center gap-2"><RefreshCcw className="h-3.5 w-3.5" /> Keep in Cash Drawer</label>
                  <Input type="number" value={allocations.drawer} onChange={e => setAllocations(prev => ({ ...prev, drawer: e.target.value }))} disabled={isClosed} />
                </div>

                <div className="pt-2">
                  <label className="text-xs font-medium">Notes / Remarks</label>
                  <textarea 
                    className="w-full h-20 rounded-md border border-input bg-background px-3 py-2 text-sm mt-1 focus:outline-none focus:ring-2 focus:ring-primary/20" 
                    value={notes} 
                    onChange={e => setNotes(e.target.value)} 
                    disabled={isClosed}
                    placeholder="Any reason for discrepancy?"
                  />
                </div>
              </div>

              {!isClosed && (
                <Button className="w-full h-12 gap-2" onClick={handleSaveClosure} disabled={saving}>
                  <Save className="h-5 w-5" /> {saving ? "Saving..." : "Finalize Day Closure"}
                </Button>
              )}
              {isClosed && (
                <div className="p-3 bg-green-500/10 rounded-lg text-green-600 text-sm font-bold text-center">
                  Books are closed for {new Date().toLocaleDateString()}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default DayClosurePage;
