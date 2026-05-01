import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { startOfMonth, endOfMonth, subMonths } from "date-fns";
import { 
  TrendingUp, TrendingDown, DollarSign, Calendar, 
  ArrowUpRight, ArrowDownLeft, Printer
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import AdminLayout from "./AdminLayout";

interface PnLData {
  income: { name: string; amount: number }[];
  expenses: { name: string; amount: number }[];
  totalIncome: number;
  totalExpenses: number;
  netProfit: number;
}

const ProfitAndLossPage = () => {
  const [dateRange, setDateRange] = useState("current_month");
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<PnLData>({
    income: [],
    expenses: [],
    totalIncome: 0,
    totalExpenses: 0,
    netProfit: 0
  });

  const fetchPnL = async () => {
    setLoading(true);
    let start: Date, end: Date;

    const now = new Date();
    if (dateRange === "current_month") {
      start = startOfMonth(now);
      end = endOfMonth(now);
    } else if (dateRange === "last_month") {
      const lastMonth = subMonths(now, 1);
      start = startOfMonth(lastMonth);
      end = endOfMonth(lastMonth);
    } else {
      start = startOfMonth(subMonths(now, 2));
      end = endOfMonth(now);
    }

    const { data: lines, error } = await supabase
      .from("journal_lines")
      .select("account_name, account_type, debit, credit, created_at")
      .gte("created_at", start.toISOString())
      .lte("created_at", end.toISOString());

    if (error) {
      console.error(error);
      setLoading(false);
      return;
    }

    const incomeMap: Record<string, number> = {};
    const expenseMap: Record<string, number> = {};
    let totalIncome = 0;
    let totalExpenses = 0;

    (lines || []).forEach(line => {
      const amt = Number(line.credit) - Number(line.debit); 
      const expAmt = Number(line.debit) - Number(line.credit); 

      if (line.account_type === "income") {
        incomeMap[line.account_name] = (incomeMap[line.account_name] || 0) + amt;
        totalIncome += amt;
      } else if (line.account_type === "expense") {
        expenseMap[line.account_name] = (expenseMap[line.account_name] || 0) + expAmt;
        totalExpenses += expAmt;
      }
    });

    setData({
      income: Object.entries(incomeMap).map(([name, amount]) => ({ name, amount })),
      expenses: Object.entries(expenseMap).map(([name, amount]) => ({ name, amount })),
      totalIncome,
      totalExpenses,
      netProfit: totalIncome - totalExpenses
    });
    setLoading(false);
  };

  useEffect(() => { fetchPnL(); }, [dateRange]);

  return (
    <AdminLayout 
      title="Profit & Loss Statement" 
      subtitle="Income and Expense analysis"
      actions={
        <div className="flex items-center gap-2">
          <Select value={dateRange} onValueChange={setDateRange}>
            <SelectTrigger className="w-[180px]">
              <Calendar className="h-4 w-4 mr-2" />
              <SelectValue placeholder="Period" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="current_month">Current Month</SelectItem>
              <SelectItem value="last_month">Last Month</SelectItem>
              <SelectItem value="last_3_months">Last 3 Months</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={() => window.print()} className="gap-2">
            <Printer className="h-4 w-4" /> Print
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="bg-emerald-50 dark:bg-emerald-950/20 border-emerald-100 dark:border-emerald-800">
            <CardHeader className="pb-2 text-emerald-600 dark:text-emerald-400 font-bold">
              <TrendingUp className="h-4 w-4 inline mr-2" /> Total Income
            </CardHeader>
            <CardContent className="text-2xl font-black text-emerald-700">
              UGX {data.totalIncome.toLocaleString()}
            </CardContent>
          </Card>
          <Card className="bg-red-50 dark:bg-red-950/20 border-red-100 dark:border-red-800">
            <CardHeader className="pb-2 text-red-600 dark:text-red-400 font-bold">
              <TrendingDown className="h-4 w-4 inline mr-2" /> Total Expenses
            </CardHeader>
            <CardContent className="text-2xl font-black text-red-700">
              UGX {data.totalExpenses.toLocaleString()}
            </CardContent>
          </Card>
          <Card className="bg-primary/5 border-primary/20">
            <CardHeader className="pb-2 font-bold">
              <DollarSign className="h-4 w-4 inline mr-2" /> Net Profit
            </CardHeader>
            <CardContent className={`text-2xl font-black ${data.netProfit >= 0 ? "text-primary" : "text-destructive"}`}>
              UGX {data.netProfit.toLocaleString()}
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader className="bg-muted/30 py-3 font-bold text-emerald-600 flex flex-row items-center gap-2">
              <ArrowUpRight className="h-5 w-5" /> Operating Income
            </CardHeader>
            <CardContent className="p-0">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-border">
                  {data.income.map(item => (
                    <tr key={item.name} className="hover:bg-muted/20">
                      <td className="px-4 py-3">{item.name}</td>
                      <td className="px-4 py-3 text-right font-bold">UGX {item.amount.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="bg-muted/30 py-3 font-bold text-red-600 flex flex-row items-center gap-2">
              <ArrowDownLeft className="h-5 w-5" /> Operating Expenses
            </CardHeader>
            <CardContent className="p-0">
              <table className="w-full text-sm">
                <tbody className="divide-y divide-border">
                  {data.expenses.map(item => (
                    <tr key={item.name} className="hover:bg-muted/20">
                      <td className="px-4 py-3">{item.name}</td>
                      <td className="px-4 py-3 text-right font-bold">UGX {item.amount.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      </div>
    </AdminLayout>
  );
};

export default ProfitAndLossPage;
