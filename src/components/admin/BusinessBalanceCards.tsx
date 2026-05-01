import { Wallet, ArrowUpRight, ArrowDownRight, Scale } from "lucide-react";
import { useBusinessBalance } from "@/hooks/useBusinessBalance";

interface Props {
  dateFrom: string;
  dateTo: string;
  /** Optional label to show alongside the period range */
  label?: string;
}

const fmt = (n: number) => `UGX ${Math.round(n).toLocaleString()}`;

/**
 * Banner of 3 cards showing opening, movement and closing business cash balance
 * for the selected reporting period. Uses the journal_lines ledger as source of
 * truth so figures match the Balance Sheet / Day Book.
 */
const BusinessBalanceCards = ({ dateFrom, dateTo, label }: Props) => {
  const { opening, closing, movement, loading } = useBusinessBalance(dateFrom, dateTo);
  const positive = movement >= 0;

  return (
    <div className="bg-gradient-to-r from-primary/5 via-card to-primary/5 border border-border rounded-xl p-4 sm:p-5">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Scale className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-bold">Business Cash Position {label ? `— ${label}` : ""}</h3>
        </div>
        <span className="text-[11px] text-muted-foreground font-medium">
          {dateFrom} → {dateTo}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-card rounded-lg border border-border p-3">
          <div className="flex items-center gap-1.5 text-muted-foreground text-xs mb-1">
            <Wallet className="h-3.5 w-3.5" /> Opening Balance
          </div>
          <p className="text-lg sm:text-xl font-black">{loading ? "…" : fmt(opening)}</p>
          <p className="text-[10px] text-muted-foreground mt-0.5">Cash + Bank before {dateFrom}</p>
        </div>
        <div className="bg-card rounded-lg border border-border p-3">
          <div className="flex items-center gap-1.5 text-muted-foreground text-xs mb-1">
            {positive ? <ArrowUpRight className="h-3.5 w-3.5 text-green-600" /> : <ArrowDownRight className="h-3.5 w-3.5 text-destructive" />}
            Net Movement
          </div>
          <p className={`text-lg sm:text-xl font-black ${positive ? "text-green-600" : "text-destructive"}`}>
            {loading ? "…" : `${positive ? "+" : "-"}${fmt(Math.abs(movement))}`}
          </p>
          <p className="text-[10px] text-muted-foreground mt-0.5">Inflows – Outflows during period</p>
        </div>
        <div className="bg-primary/10 rounded-lg border-2 border-primary/30 p-3">
          <div className="flex items-center gap-1.5 text-primary text-xs mb-1 font-semibold">
            <Wallet className="h-3.5 w-3.5" /> Closing Balance
          </div>
          <p className="text-lg sm:text-xl font-black text-primary">{loading ? "…" : fmt(closing)}</p>
          <p className="text-[10px] text-muted-foreground mt-0.5">Cash + Bank as of {dateTo}</p>
        </div>
      </div>
    </div>
  );
};

export default BusinessBalanceCards;
