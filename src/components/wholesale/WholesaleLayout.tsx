import { ReactNode } from "react";
import { LogOut, ShoppingCart } from "lucide-react";
import { useNavigate } from "react-router-dom";
import logo from "@/assets/marvid-logo.png";
import ThemeToggle from "@/components/ThemeToggle";

interface WholesaleLayoutProps {
  children: ReactNode;
  title: string;
}

const WholesaleLayout = ({ children, title }: WholesaleLayoutProps) => {
  const navigate = useNavigate();

  return (
    <div className="h-screen flex flex-col bg-muted/30 overflow-hidden">
      {/* Top Header */}
      <header className="bg-background border-b border-border px-4 md:px-6 py-3 flex items-center justify-between shrink-0 shadow-sm z-10">
        <div className="flex items-center gap-3">
          <img src={logo} alt="Logo" className="h-10 md:h-12" />
          <div className="h-8 w-[1px] bg-border hidden md:block mx-1" />
          <h1 className="text-lg font-bold bg-gradient-to-r from-primary to-primary/70 bg-clip-text text-transparent">
            {title}
          </h1>
        </div>
        
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <button 
            onClick={() => navigate("/")}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Exit Portal</span>
          </button>
        </div>
      </header>

      {/* Content Area */}
      <main className="flex-1 overflow-auto p-4 md:p-6 bg-[#fcfcfd] dark:bg-[#0a0a0b]">
        <div className="max-w-7xl mx-auto h-full">
          {children}
        </div>
      </main>

      {/* Simple Footer */}
      <footer className="border-t border-border bg-background px-4 py-2 text-center text-[11px] text-muted-foreground shrink-0">
        Wholesale Ordering System powered by <span className="font-semibold text-foreground">TennaHub Technologies Ltd</span>
      </footer>
    </div>
  );
};

export default WholesaleLayout;
