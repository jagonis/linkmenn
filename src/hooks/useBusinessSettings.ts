import { useState, useEffect } from "react";

const DEFAULT_SETTINGS = {
  businessName: "Maridallah Pharmacy LTD",
  tagline: "Your Health, Our Priority",
  address: "Nkokonjeru T.C, Buikwe, Uganda",
  phone: "+256 771 496814",
  email: "info.maridallahpharmltd@gmail.com",
  footerNote: "Thank you for choosing Maridallah Pharmacy LTD!",
  showLogo: true,
  logoUrl: "/maridallah-logo.png",
  logoSize: "60px",
  logoAlign: "center" as "left" | "center" | "right",
  paperWidth: "80mm",
  fontSize: "12px",
};

export type BusinessSettings = typeof DEFAULT_SETTINGS;

const OLD_DEFAULT_LOGO = "https://ogygtkyeepmaljsnoapg.supabase.co/storage/v1/object/public/product-images/receipt-logo/default-logo.png";

const normalize = (parsed: BusinessSettings) => {
  if (!parsed.logoUrl || parsed.logoUrl === OLD_DEFAULT_LOGO) parsed.logoUrl = DEFAULT_SETTINGS.logoUrl;
  return parsed;
};

export const useBusinessSettings = () => {
  const [settings, setSettings] = useState<BusinessSettings>(() => {
    const saved = localStorage.getItem("marvid_receipt_settings");
    if (saved) {
      return normalize({ ...DEFAULT_SETTINGS, ...JSON.parse(saved) });
    }
    return DEFAULT_SETTINGS;
  });

  useEffect(() => {
    const handler = () => {
      const saved = localStorage.getItem("marvid_receipt_settings");
      if (saved) setSettings(normalize({ ...DEFAULT_SETTINGS, ...JSON.parse(saved) }));
    };
    window.addEventListener("storage", handler);
    const interval = setInterval(() => {
      const saved = localStorage.getItem("marvid_receipt_settings");
      if (saved) {
        const parsed = normalize({ ...DEFAULT_SETTINGS, ...JSON.parse(saved) });
        setSettings(prev => JSON.stringify(prev) !== JSON.stringify(parsed) ? parsed : prev);
      }
    }, 2000);
    return () => { window.removeEventListener("storage", handler); clearInterval(interval); };
  }, []);

  return settings;
};
