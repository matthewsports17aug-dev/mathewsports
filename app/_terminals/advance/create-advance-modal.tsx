"use client";

import { useState } from "react";
import { Clock, Loader2, X } from "lucide-react";
import { balanceDue, cgstSgst, round2, type AdvanceItem, type AdvanceOrder } from "@/lib/payments";
import PaymentPicker, { initialPayState, payStateError, splitParts, type PayState } from "./payment-picker";
import { advanceMessage } from "@/lib/whatsapp-message";
import BillGeneratedModal from "@/app/_terminals/bill-generated-modal";
import { PrintSettingsModal, PreviewModal, fmtDate, inr, shareOnWhatsApp, type AdvanceActions, type AdvanceBranch } from "./shared";

export type AdvanceCart = {
  customerName: string;
  customerPhone: string;
  source: "ONLINE" | "OFFLINE";
  items: AdvanceItem[];
  discountType: "PERCENT" | "FIXED";
  discountValue: number;
  isGst: boolean;
  gstPercentage: number;
  deliveryFee: number;
  // figures as shown on the billing panel
  subtotal: number;
  discountAmount: number;
  gstAmount: number;
  total: number;
};

/** "Save as Advance Order": takes a deposit for the current cart. */
export default function CreateAdvanceModal({
  cart,
  branch,
  actions,
  onClose,
  onSaved,
}: {
  cart: AdvanceCart;
  branch: AdvanceBranch;
  actions: AdvanceActions;
  onClose: () => void;
  /** Called once the order is stored (the terminal clears the cart). */
  onSaved: (order: AdvanceOrder) => void;
}) {
  const [deposit, setDeposit] = useState<number | "">("");
  const [pay, setPay] = useState<PayState>(initialPayState);
  const [deliveryDate, setDeliveryDate] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<AdvanceOrder | null>(null);
  const [printing, setPrinting] = useState(false);
  const [previewing, setPreviewing] = useState(false);

  const amount = Number(deposit) || 0;
  const payError = payStateError(pay, amount);

  const confirm = async () => {
    setError("");
    if (amount <= 0) return setError("Enter the deposit amount.");
    if (amount > cart.total + 0.001) return setError("Deposit can't be more than the order total. Use Complete Sale for full payment.");
    if (payError) return setError(payError);
    setBusy(true);
    try {
      const order = await actions.create({
        customerName: cart.customerName,
        customerPhone: cart.customerPhone,
        source: cart.source,
        items: cart.items,
        discountType: cart.discountType,
        discountValue: cart.discountValue,
        isGst: cart.isGst,
        gstPercentage: cart.gstPercentage,
        deliveryFee: cart.deliveryFee,
        deposit: { mode: pay.mode, split: pay.mode === "SPLIT" ? splitParts(pay, amount) : undefined, amount },
        deliveryDate: deliveryDate || null,
        notes: notes || null,
      });
      setSaved(order);
      onSaved(order);
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : "Could not save the advance order.");
    } finally {
      setBusy(false);
    }
  };

  const receiptUrl = saved ? `${branch.receiptBase}/${saved.id}` : "";


  if (saved) {
    const dep = saved.payments[0];
    const parts = [dep?.cash && `Cash ${inr(dep.cash)}`, dep?.gpay && `UPI ${inr(dep.gpay)}`, dep?.card && `Card ${inr(dep.card)}`].filter(Boolean).join(" + ");
    return (
      <>
        <BillGeneratedModal
          title="Advance Order Saved"
          badge="Deposit"
          bill={{
            id: saved.id,
            isGst: saved.is_gst,
            paymentMethod: dep?.mode ?? "CASH",
            grandTotal: saved.total_amount,
            amountReceived: saved.deposit_amount,
            items: saved.items.map((i) => ({ name: i.name, qty: i.qty, price: i.price })),
            customerPhone: saved.customer_phone,
          }}
          rows={[
            { label: "Order Total", value: inr(saved.total_amount), big: true },
            { label: "Deposit Paid", value: inr(saved.deposit_amount), sub: dep?.mode === "SPLIT" ? parts : undefined },
          ]}
          highlight={{ label: "Balance Due", value: inr(balanceDue(saved)) }}
          note={saved.delivery_date ? `Delivery on ${fmtDate(saved.delivery_date)}. Not counted as revenue until the balance is paid.` : "Not counted as revenue until the balance is paid."}
          onPrint={() => setPrinting(true)}
          onView={() => setPreviewing(true)}
          onWhatsApp={(phone) =>
            shareOnWhatsApp(phone, advanceMessage(saved, branch.shopName, `${window.location.origin}${receiptUrl}`).split("\n"))
          }
          onNewSale={onClose}
        />
        {previewing && <PreviewModal url={receiptUrl} onClose={() => setPreviewing(false)} onPrint={() => setPrinting(true)} />}
        {printing && <PrintSettingsModal url={receiptUrl} onClose={() => setPrinting(false)} />}
      </>
    );
  }

  return (
    <div className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto animate-in zoom-in-95 duration-200" onClick={(e) => e.stopPropagation()}>
        {(
          <>
            <div className="flex items-start justify-between px-6 pt-6 pb-4 border-b border-black/5">
              <div>
                <h2 className="text-xl font-black tracking-tight">Save as Advance Order</h2>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--brand-primary-dark)] mt-0.5">Not counted as revenue until fully paid</p>
              </div>
              <button onClick={onClose} className="w-8 h-8 rounded-lg hover:bg-black/5 flex items-center justify-center cursor-pointer" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-5">
              {/* What's being booked */}
              <div className="rounded-2xl border border-[var(--brand-primary)]/30 bg-[var(--brand-tint)]/50 p-4 text-xs space-y-1.5">
                <Row k={`Subtotal (${cart.items.reduce((t, i) => t + i.qty, 0)} items)`} v={inr(cart.subtotal)} />
                {cart.discountAmount > 0 && (
                  <Row k={`Discount${cart.discountType === "PERCENT" ? ` (${cart.discountValue}%)` : ""}`} v={`− ${inr(cart.discountAmount)}`} />
                )}
                {cart.isGst && (
                  <>
                    <Row k={`CGST (${round2(cart.gstPercentage / 2)}%)`} v={inr(cgstSgst(cart.gstPercentage, cart.gstAmount).cgst)} />
                    <Row k={`SGST (${round2(cart.gstPercentage / 2)}%)`} v={inr(cgstSgst(cart.gstPercentage, cart.gstAmount).sgst)} />
                  </>
                )}
                {cart.deliveryFee > 0 && <Row k="Delivery" v={inr(cart.deliveryFee)} />}
                <div className="flex justify-between pt-2 mt-1 border-t border-black/10 text-sm font-black">
                  <span className="uppercase tracking-wider">Order total</span>
                  <span>{inr(cart.total)}</span>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-black/70 mb-1.5">Deposit amount (₹) *</label>
                <input
                  type="number"
                  autoFocus
                  value={deposit}
                  onWheel={(e) => e.currentTarget.blur()}
                  onChange={(e) => {
                    const v = e.target.value === "" ? "" : Math.max(0, parseFloat(e.target.value) || 0);
                    setDeposit(v);
                    // keep a split in step with the new deposit
                    if (pay.mode === "SPLIT") setPay({ ...pay, split: { CASH: 0, GPAY: 0, CARD: 0, [pay.splitModes[0]]: Number(v) || 0 } });
                  }}
                  placeholder="0.00"
                  className="w-full h-12 px-4 rounded-xl border-2 border-[var(--brand-primary)]/40 focus:border-[var(--brand-primary)] text-lg font-black outline-none"
                />
                {amount > 0 && amount <= cart.total && (
                  <p className="mt-1.5 text-xs font-bold text-black/60">
                    Balance due after deposit: <span className="text-[var(--brand-primary-dark)]">{inr(cart.total - amount)}</span>
                  </p>
                )}
              </div>

              <PaymentPicker value={pay} onChange={setPay} amount={amount} label="Deposit payment mode" />

              <label className="block">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-black/70 mb-1.5">Expected delivery date</span>
                <input type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} className="w-full h-11 px-3 rounded-xl border border-black/10 text-sm font-bold outline-none focus:border-[var(--brand-primary)]" />
              </label>

              <label className="block">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-black/70 mb-1.5">Notes (optional)</span>
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="e.g. Size preference, follow-up needed…" className="w-full px-3 py-2.5 rounded-xl border border-black/10 text-sm outline-none focus:border-[var(--brand-primary)] resize-none" />
              </label>

              {error && <p className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">{error}</p>}

              <button
                onClick={confirm}
                disabled={busy}
                className="w-full h-12 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs uppercase tracking-[0.15em] flex items-center justify-center gap-2 shadow-md disabled:opacity-60 cursor-pointer"
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clock className="w-4 h-4" />}
                Confirm advance order
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Row({ k, v, big, green }: { k: string; v: string; big?: boolean; green?: boolean }) {
  return (
    <div className="flex justify-between items-center gap-3">
      <span className={`${big ? "text-sm" : "text-xs"} font-semibold text-black/70`}>{k}</span>
      <span className={`${big ? "text-lg" : "text-xs"} font-black ${green ? "text-emerald-700" : ""}`}>{v}</span>
    </div>
  );
}
