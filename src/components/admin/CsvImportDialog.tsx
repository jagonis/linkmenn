import { useState, useRef } from "react";
import { Upload, Loader2, FileText, X, Download, ClipboardList } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

type ImportTarget = "medicines" | "suppliers" | "medicine_batches" | "customer_credits" | "stock_purchase";

interface CsvImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: ImportTarget;
  onSuccess?: () => void;
  onData?: (data: any[]) => void;
}

const TARGET_CONFIG: Record<ImportTarget, {
  label: string;
  requiredColumns: string[];
  optionalColumns: string[];
  sampleRow: Record<string, string>;
}> = {
  medicines: {
    label: "Products / Inventory",
    requiredColumns: ["name", "price", "unit"],
    optionalColumns: ["description", "stock", "batch_number", "expiry_date", "product_code", "is_active", "requires_prescription"],
    sampleRow: { name: "Paracetamol 500mg", price: "2500", unit: "Box", stock: "100", batch_number: "BT-001", expiry_date: "2027-06-30", product_code: "PC-001" },
  },
  suppliers: {
    label: "Suppliers",
    requiredColumns: ["name"],
    optionalColumns: ["contact_person", "phone", "email", "address", "payment_terms"],
    sampleRow: { name: "MedPharma Ltd", contact_person: "John Doe", phone: "+256700000000", email: "info@medpharma.ug", address: "Kampala" },
  },
  medicine_batches: {
    label: "Product Batches",
    requiredColumns: ["product_id", "batch_number", "expiry_date", "quantity"],
    optionalColumns: ["mfg_date", "purchase_price", "mrp"],
    sampleRow: { product_id: "uuid-here", batch_number: "BT-001", expiry_date: "2027-06-30", quantity: "50", purchase_price: "1500", mrp: "2500" },
  },
  customer_credits: {
    label: "Customer Accounts",
    requiredColumns: ["customer_name", "customer_phone"],
    optionalColumns: ["credit_balance", "total_spent", "total_paid", "customer_type"],
    sampleRow: { customer_name: "Jane Doe", customer_phone: "+256700000000", credit_balance: "0", total_spent: "0", total_paid: "0" },
  },
  stock_purchase: {
    label: "Stock Purchase List",
    requiredColumns: ["batch_number", "expiry_date", "quantity"],
    optionalColumns: ["product_id", "product_name", "unit", "net_rate", "rate", "amount"],
    sampleRow: { product_id: "uuid-here", product_name: "Aspirin", batch_number: "B123", expiry_date: "2026-12-31", quantity: "10", unit: "Pack", net_rate: "5000", rate: "7500", amount: "50000" },
  },
};

const COLUMN_ALIASES: Record<string, string[]> = {
  product_id: ["id", "pid", "product_code", "code", "item_code", "product_id", "productid"],
  product_name: ["name", "item", "description", "product", "item_name", "product_description", "product_name"],
  batch_number: ["batch", "batch_no", "batch_#", "batch_id", "batch_number", "batch_name", "batchno"],
  expiry_date: ["expiry", "exp", "exp_date", "expiry_date", "expired", "expirydate"],
  quantity: ["qty", "stock", "quantity", "count", "qnty", "qty_ordered"],
  unit: ["uom", "measure", "package", "packaging", "unit"],
  net_rate: ["purchase_price", "cost", "buying_price", "net_rate", "purchase_rate", "buy_price", "net_price"],
  rate: ["selling_price", "mrp", "sale_price", "retail_price", "selling_rate", "rate", "mrp_price"],
  amount: ["total", "total_amount", "subtotal", "line_total", "value", "amount"],
};

const normalizeHeader = (header: string): string => {
  // Convert "Product ID" to "product_id"
  const normalized = header.trim().toLowerCase().replace(/[\s\-_.]+/g, "_").replace(/[^a-z0-9_]/g, "");
  
  // First check exact match with canonical or aliases
  for (const [canonical, aliases] of Object.entries(COLUMN_ALIASES)) {
    if (canonical === normalized || aliases.includes(normalized)) {
      return canonical;
    }
  }
  return normalized;
};

const parseCSV = (text: string): Record<string, string>[] => {
  const lines = text.trim().split("\n");
  if (lines.length < 2) return [];
  
  const firstLine = lines[0];
  const delimiter = firstLine.includes("\t") ? "\t" : ",";
  
  const rawHeaders = firstLine.split(delimiter).map(h => h.trim().replace(/^"|"$/g, ""));
  const headers = rawHeaders.map(normalizeHeader);
  
  return lines.slice(1).map(line => {
    const values: string[] = [];
    if (delimiter === "\t") {
      values.push(...line.split("\t").map(v => v.trim().replace(/^"|"$/g, "")));
    } else {
      let current = "";
      let inQuotes = false;
      for (const char of line) {
        if (char === '"') { inQuotes = !inQuotes; }
        else if (char === "," && !inQuotes) { values.push(current.trim()); current = ""; }
        else { current += char; }
      }
      values.push(current.trim());
    }
    const row: Record<string, string> = {};
    headers.forEach((h, i) => { if (h) row[h] = values[i] || ""; });
    return row;
  });
};

const CsvImportDialog = ({ open, onOpenChange, target, onSuccess, onData }: CsvImportDialogProps) => {
  const [file, setFile] = useState<File | null>(null);
  const [pasteData, setPasteData] = useState("");
  const [preview, setPreview] = useState<Record<string, string>[]>([]);
  const [importing, setImporting] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState("upload");
  const fileRef = useRef<HTMLInputElement>(null);
  const config = TARGET_CONFIG[target];

  const handleFile = async (f: File) => {
    setFile(f);
    setErrors([]);
    const text = await f.text();
    const rows = parseCSV(text);
    if (rows.length === 0) {
      setErrors(["File is empty or has no data rows"]);
      setPreview([]);
      return;
    }
    // Validate required columns
    const headers = Object.keys(rows[0]);
    const missing = config.requiredColumns.filter(c => !headers.includes(c));
    if (missing.length > 0) {
      setErrors([`Missing required columns: ${missing.join(", ")}`]);
    }
    setPreview(rows.slice(0, 5));
  };

  const handlePasteChange = (text: string) => {
    setPasteData(text);
    if (!text.trim()) {
      setPreview([]);
      setErrors([]);
      return;
    }
    const rows = parseCSV(text);
    if (rows.length === 0) {
      setPreview([]);
      return;
    }
    const headers = Object.keys(rows[0]);
    const missing = config.requiredColumns.filter(c => !headers.includes(c));
    if (missing.length > 0) {
      setErrors([`Missing required columns: ${missing.join(", ")}`]);
    } else {
      setErrors([]);
    }
    setPreview(rows.slice(0, 5));
  };

  const downloadTemplate = () => {
    const allCols = [...config.requiredColumns, ...config.optionalColumns];
    const header = allCols.join(",");
    const sample = allCols.map(c => config.sampleRow[c] || "").join(",");
    const csv = `${header}\n${sample}`;
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${target}-template.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async () => {
    if ((activeTab === "upload" && !file) || (activeTab === "paste" && !pasteData.trim()) || errors.length > 0) return;
    setImporting(true);
    try {
      const text = activeTab === "upload" ? await file!.text() : pasteData;
      const rows = parseCSV(text);
      
      // Transform rows based on target
      const records = rows.map(row => {
        const record: Record<string, any> = {};
        const allCols = [...config.requiredColumns, ...config.optionalColumns];
        allCols.forEach(col => {
          if (row[col] !== undefined && row[col] !== "") {
            // Type coercion
            if (["price", "stock", "quantity", "purchase_price", "mrp", "credit_balance", "total_spent", "total_paid", "wholesale_price", "net_rate", "rate", "amount"].includes(col)) {
              record[col] = Number(row[col]) || 0;
            } else if (["is_active", "requires_prescription"].includes(col)) {
              record[col] = row[col].toLowerCase() === "true" || row[col] === "1";
            } else {
              record[col] = row[col];
            }
          }
        });
        return record;
      });

      if (records.length === 0) throw new Error("No valid rows to import");

      if (onData) {
        onData(records);
      } else {
        const batchSize = 500;
        let imported = 0;
        for (let i = 0; i < records.length; i += batchSize) {
          const batch = records.slice(i, i + batchSize);
          const { error } = await supabase.from(target as any).insert(batch as any);
          if (error) throw error;
          imported += batch.length;
        }
        toast.success(`Imported ${imported} records into ${config.label}`);
        onSuccess?.();
      }

      reset();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err.message || "Import failed");
    } finally {
      setImporting(false);
    }
  };

  const reset = () => {
    setFile(null);
    setPasteData("");
    setPreview([]);
    setErrors([]);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) reset(); onOpenChange(o); }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5 text-primary" />
            Bulk Import {config.label}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          <div className="flex items-center justify-between p-3 rounded-lg border border-border bg-muted/30">
            <div>
              <p className="text-sm font-medium">Download CSV Template</p>
              <p className="text-[10px] text-muted-foreground break-all">Required: {config.requiredColumns.join(", ")}</p>
            </div>
            <Button variant="outline" size="sm" onClick={downloadTemplate} className="gap-1.5 shrink-0">
              <Download className="h-3.5 w-3.5" /> Template
            </Button>
          </div>

          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="upload" className="gap-2"><Upload className="h-4 w-4" /> Upload File</TabsTrigger>
              <TabsTrigger value="paste" className="gap-2"><ClipboardList className="h-4 w-4" /> Paste Data</TabsTrigger>
            </TabsList>
            
            <TabsContent value="upload" className="space-y-4 pt-4">
              {!file ? (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="w-full border-2 border-dashed border-border rounded-lg p-8 flex flex-col items-center gap-2 hover:bg-muted/30 transition-colors"
                >
                  <FileText className="h-8 w-8 text-muted-foreground" />
                  <p className="text-sm font-medium">Click to select CSV file</p>
                  <p className="text-xs text-muted-foreground">Supports .csv and .txt (TSV) files</p>
                </button>
              ) : (
                <div className="flex items-center justify-between p-3 rounded-lg border border-primary/30 bg-primary/5">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-primary" />
                    <span className="text-sm font-medium">{file.name}</span>
                  </div>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setFile(null)}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.txt"
                className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ""; }}
              />
            </TabsContent>

            <TabsContent value="paste" className="space-y-4 pt-4">
              <Textarea 
                placeholder="Paste your data here (Copy from Excel or a TSV/CSV file)..." 
                className="min-h-[200px] font-mono text-xs"
                value={pasteData}
                onChange={e => handlePasteChange(e.target.value)}
              />
              <p className="text-[10px] text-muted-foreground">
                Tip: You can copy a range of cells from Excel and paste them directly here.
              </p>
            </TabsContent>
          </Tabs>

          {errors.length > 0 && (
            <div className="p-3 rounded-lg border border-destructive/30 bg-destructive/5 text-sm text-destructive">
              {errors.map((e, i) => <p key={i}>{e}</p>)}
            </div>
          )}

          {preview.length > 0 && (
            <div>
              <p className="text-sm font-medium mb-2">Preview (first {preview.length} rows):</p>
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-[10px]">
                  <thead>
                    <tr className="bg-muted/50">
                      {Object.keys(preview[0]).map(h => (
                        <th key={h} className="px-2 py-1.5 font-semibold text-left whitespace-nowrap border-r border-border last:border-0">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {preview.map((row, i) => (
                      <tr key={i}>
                        {Object.values(row).map((v, j) => (
                          <td key={j} className="px-2 py-1.5 whitespace-nowrap max-w-[120px] truncate border-r border-border last:border-0">{v}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button onClick={handleImport} disabled={((activeTab === "upload" && !file) || (activeTab === "paste" && !pasteData.trim())) || errors.length > 0 || importing} className="gap-2">
              {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {importing ? "Importing..." : "Start Import"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default CsvImportDialog;

