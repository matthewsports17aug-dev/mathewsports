"use client";

import { useState } from "react";
import { Printer, X } from "lucide-react";
import type { AdvanceOrder } from "@/lib/payments";
import type { CreateAdvanceInput, FinalizeInput } from "@/lib/advance";

/** Server actions a terminal hands to the advance-order screens (bound to its branch). */
export type AdvanceActions = {
  list: () => Promise<AdvanceOrder[]>;
  create: (input: CreateAdvanceInput) => Promise<AdvanceOrder>;
  setStatus: (id: string, status: "PENDING" | "READY") => Promise<void>;
  setDeliveryDate: (id: string, date: string | null) => Promise<void>;
  finalize: (id: string, input: FinalizeInput) => Promise<{ orderId: string; amountCollected: number }>;
  cancel: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
};

export type AdvanceBranch = {
  shopName: string;
  // shown at the end of WhatsApp messages
  shopPhone?: string;
  phone?: string;
  address?: string;
  instagram?: string;
  /** e.g. "/advance" or "/pos2/advance" */
  receiptBase: string;
  /** e.g. "/invoice" or "/pos2/invoice" */
  invoiceBase: string;
};

export const inr = (v: number) => "₹" + (v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fmtDate = (iso: string | null) =>
  iso ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" }) : "—";

export type PrintFormat = "thermal58" | "thermal80" | "a4" | "a5";

function Opt({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-1 py-3 rounded-xl border-2 text-sm font-bold transition-all cursor-pointer ${
        active ? "border-[var(--brand-primary)] bg-[var(--brand-tint)] text-[var(--brand-primary-dark)]" : "border-black/10 text-black/60 hover:border-black/25"
      }`}
    >
      {children}
    </button>
  );
}

/**
 * Prints a receipt/invoice page without leaving the current screen: loads it
 * in a hidden frame and opens the print dialog right here. No new tab, so
 * pop-up blockers and installed-app windows can't get in the way.
 */
export function printInPlace(target: string) {
  document.getElementById("pos-print-frame")?.remove();
  const frame = document.createElement("iframe");
  frame.id = "pos-print-frame";
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
  frame.onload = () => {
    const w = frame.contentWindow;
    if (!w) return;
    // give the logo and fonts a moment, then print
    setTimeout(() => {
      try {
        w.focus();
        w.print();
      } catch {
        window.open(target, "_blank"); // last resort
      }
    }, 500);
    w.addEventListener("afterprint", () => setTimeout(() => frame.remove(), 1000));
  };
  frame.src = target;
  document.body.appendChild(frame);
}

/** Printer choice → prints the receipt in that format. */
export function PrintSettingsModal({ url, onClose, sameTab = false }: { url: string; onClose: () => void; sameTab?: boolean }) {
  const [kind, setKind] = useState<"thermal" | "sheet">(() =>
    typeof window !== "undefined" && localStorage.getItem("print_kind") === "sheet" ? "sheet" : "thermal",
  );
  const [size, setSize] = useState<PrintFormat>(() => {
    const saved = typeof window !== "undefined" ? (localStorage.getItem("print_format") as PrintFormat | null) : null;
    return saved ?? "thermal80";
  });
  const effective: PrintFormat = kind === "thermal" ? (size === "thermal58" ? "thermal58" : "thermal80") : size === "a5" ? "a5" : "a4";

  const print = () => {
    localStorage.setItem("print_kind", kind);
    localStorage.setItem("print_format", effective);
    const sep = url.includes("?") ? "&" : "?";
    if (sameTab) {
      // Already on the receipt page: reload it in the chosen format and print.
      window.location.assign(`${url}${sep}format=${effective}&print=1`);
    } else {
      printInPlace(`${url}${sep}format=${effective}`);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[500] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 bg-[#141414] text-white">
          <p className="flex items-center gap-2 text-sm font-black uppercase tracking-wider">
            <Printer className="w-4 h-4" /> Print settings
          </p>
          <button onClick={onClose} className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-5">
          <div>
            <p className="text-[11px] font-black uppercase tracking-wider mb-2">Printer type</p>
            <div className="flex gap-3">
              <Opt active={kind === "thermal"} onClick={() => { setKind("thermal"); setSize("thermal80"); }}>Thermal roll</Opt>
              <Opt active={kind === "sheet"} onClick={() => { setKind("sheet"); setSize("a4"); }}>Sheet (A4/A5)</Opt>
            </div>
          </div>
          <div>
            <p className="text-[11px] font-black uppercase tracking-wider mb-2">Paper size</p>
            <div className="flex gap-3">
              {kind === "thermal" ? (
                <>
                  <Opt active={effective === "thermal58"} onClick={() => setSize("thermal58")}>58 mm</Opt>
                  <Opt active={effective === "thermal80"} onClick={() => setSize("thermal80")}>80 mm</Opt>
                </>
              ) : (
                <>
                  <Opt active={effective === "a4"} onClick={() => setSize("a4")}>A4</Opt>
                  <Opt active={effective === "a5"} onClick={() => setSize("a5")}>A5</Opt>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-3 px-5 py-4 border-t border-black/5 bg-black/[0.02]">
          <button onClick={onClose} className="px-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider text-black/60 hover:bg-black/5 cursor-pointer">
            Cancel
          </button>
          <button
            onClick={print}
            className="px-5 py-2.5 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-on-primary)] text-xs font-bold uppercase tracking-wider flex items-center gap-2 shadow-md cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Print now
          </button>
        </div>
      </div>
    </div>
  );
}

/** Opens WhatsApp with a short receipt message and link. */
export function shareOnWhatsApp(phone: string, lines: string[]) {
  const clean = phone.replace(/\D/g, "").slice(-10);
  if (clean.length !== 10) {
    alert("This customer has no valid 10-digit mobile number.");
    return;
  }
  const url = `https://api.whatsapp.com/send/?phone=91${clean}&text=${encodeURIComponent(lines.join("\n"))}`;
  if (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) window.location.href = url;
  else window.open(url, "_blank");
}

/** In-app preview of an invoice/receipt page, with Print and "open full page". */
export function PreviewModal({ url, onClose, onPrint }: { url: string; onClose: () => void; onPrint: () => void }) {
  const id = url.split("/").pop();
  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[400] flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-150" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl h-[92vh] sm:h-[88vh] flex flex-col overflow-hidden border border-neutral-300" onClick={(e) => e.stopPropagation()}>
        <div className="px-4 py-2.5 flex justify-between items-center bg-neutral-900 text-white shrink-0">
          <h3 className="font-bold text-xs uppercase tracking-wider flex items-center gap-2">
            <Printer className="w-3.5 h-3.5 text-neutral-300" /> Invoice preview • #{id}
          </h3>
          <div className="flex items-center gap-2">
            <button onClick={onPrint} className="text-[11px] font-semibold text-neutral-300 hover:text-white px-2.5 py-1 bg-white/10 hover:bg-white/20 rounded cursor-pointer">
              Print
            </button>
            <a href={url} target="_blank" rel="noopener noreferrer" className="text-[11px] font-semibold text-neutral-300 hover:text-white px-2.5 py-1 bg-white/10 hover:bg-white/20 rounded">
              Open full page ↗
            </a>
            <button onClick={onClose} className="w-7 h-7 flex items-center justify-center bg-white/10 hover:bg-white/20 rounded cursor-pointer" aria-label="Close preview">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <iframe src={url} className="flex-1 w-full border-none bg-neutral-100" title={`Preview ${id}`} />
      </div>
    </div>
  );
}
