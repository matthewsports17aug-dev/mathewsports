import { AtSign, Mail, MapPin, Phone, Store } from "lucide-react";
import type { StoredOrder } from "@/lib/db";
import type { ShopProfile } from "@/lib/shop";
import { cgstSgst, modeLabel, type AdvanceOrder, type PaymentMode } from "@/lib/payments";
import ReceiptToolbar from "./receipt-toolbar";

const inr = (v: number) => "₹" + (v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type PaymentRow = { label: string; amount: number; detail?: string };

/** How a bill was paid, one row per payment (advance + balance when it completed an advance order). */
export function invoicePayments(o: StoredOrder, advance: AdvanceOrder | null): PaymentRow[] {
  const parts = (p: { cash: number; gpay: number; card: number }) =>
    [p.cash && `Cash ${inr(p.cash)}`, p.gpay && `UPI ${inr(p.gpay)}`, p.card && `Card ${inr(p.card)}`].filter(Boolean).join(" + ");
  if (advance && advance.payments.length) {
    return advance.payments.map((p) => ({
      label: `${p.kind === "DEPOSIT" ? "Advance paid" : "Balance paid"} · ${modeLabel(p.mode)}`,
      amount: p.amount,
      detail: p.mode === "SPLIT" ? parts(p) : undefined,
    }));
  }
  const mode = (o.payment_mode ?? "CASH") as PaymentMode;
  const split = { cash: o.split_cash ?? 0, gpay: o.split_gpay ?? 0, card: o.split_card ?? 0 };
  return [{ label: `Paid · ${modeLabel(mode)}`, amount: o.grand_total, detail: mode === "SPLIT" ? parts(split) : undefined }];
}

/** Bill lines split into items, GST and CGST/SGST. */
export function invoiceBreakdown(o: StoredOrder) {
  const gstLine = o.order_items.find((i) => i.snapshot_name.startsWith("GST ("));
  const items = o.order_items.filter((i) => !i.snapshot_name.startsWith("GST ("));
  const gstAmount = gstLine ? gstLine.snapshot_price * gstLine.quantity : 0;
  const gstRate = gstLine ? parseFloat(gstLine.snapshot_name.replace(/[^0-9.]/g, "")) || 0 : 0;
  return { isGst: Boolean(gstLine), items, gstAmount, gstRate, split: cgstSgst(gstRate, gstAmount) };
}

const PAGE: Record<"a4" | "a5", { page: string; width: string }> = {
  a4: { page: "size: A4; margin: 12mm;", width: "max-w-[800px]" },
  a5: { page: "size: A5; margin: 8mm;", width: "max-w-[560px]" },
};

/** A4 / A5 invoice — same layout as the advance-order bill. */
export default function InvoiceSheet({
  order: o,
  shop,
  format,
  advance,
}: {
  order: StoredOrder;
  shop: ShopProfile;
  format: "a4" | "a5";
  advance: AdvanceOrder | null;
}) {
  const b = invoiceBreakdown(o);
  const payments = invoicePayments(o, advance);
  const when = new Date(o.created_at);
  const phone = o.customer_phone.split("_")[0];
  const cashTendered = (o.payment_mode ?? "CASH") === "CASH" && !advance && o.cash_received > o.grand_total ? o.cash_received : 0;
  const a5 = format === "a5";

  const contacts = [
    shop.shopPhone && { icon: <Store className="w-3 h-3" />, text: shop.shopPhone },
    shop.phone && { icon: <Phone className="w-3 h-3" />, text: shop.phone },
    shop.email && { icon: <Mail className="w-3 h-3" />, text: shop.email },
    shop.instagram && { icon: <AtSign className="w-3 h-3" />, text: shop.instagram.replace(/^@/, "") },
  ].filter(Boolean) as { icon: React.ReactNode; text: string }[];

  const totals: [string, string][] = [
    ["Subtotal", inr(o.subtotal)],
    ...(o.discount_amount > 0
      ? [[`Discount${o.discount_type === "PERCENT" ? ` (${o.discount_value}%)` : ""}`, `− ${inr(o.discount_amount)}`] as [string, string]]
      : []),
    ...(b.isGst
      ? ([
          [`CGST @ ${b.split.rate}%`, inr(b.split.cgst)],
          [`SGST @ ${b.split.rate}%`, inr(b.split.sgst)],
        ] as [string, string][])
      : []),
    ...(o.delivery_fee > 0 ? [["Delivery", inr(o.delivery_fee)] as [string, string]] : []),
  ];

  return (
    <div className="min-h-screen bg-[#F4F4F2] print:bg-white py-8 print:py-0 px-4 print:px-0 flex flex-col items-center font-sans">
      <style>{`@media print { @page { ${PAGE[format].page} } body { background: #fff !important; } }`}</style>
      <ReceiptToolbar format={format} />

      <div className={`w-full ${PAGE[format].width} bg-white text-black rounded-2xl print:rounded-none border border-black/10 print:border-0 shadow-xl print:shadow-none ${a5 ? "p-6 text-[11px]" : "p-10 text-sm"}`}>
        {/* Header: shop left, bill details right */}
        <div className="flex items-start justify-between gap-4 pb-5 border-b-2 border-[var(--brand-primary)]">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className={`${a5 ? "h-12 max-w-[110px]" : "h-16 max-w-[150px]"} shrink-0 flex items-center`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={shop.logoOnLight} alt={`${shop.shopName} logo`} className="max-h-full max-w-full object-contain" />
            </div>
            <div className="min-w-0">
              <h1 className={`${a5 ? "text-base" : "text-xl"} font-black text-[var(--brand-primary-dark)] uppercase tracking-tight leading-tight`}>{shop.shopName}</h1>
              {shop.ownerName && <p className="font-semibold text-black/70">{shop.ownerName}</p>}
              {shop.address && (
                <p className="flex items-start gap-1 text-black/60 mt-0.5">
                  <MapPin className="w-3 h-3 mt-0.5 shrink-0" />
                  {shop.address}
                </p>
              )}
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 text-black/70">
                {contacts.map((c) => (
                  <span key={c.text} className="flex items-center gap-1">
                    {c.icon}
                    {c.text}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <p className={`${a5 ? "text-sm" : "text-lg"} font-black uppercase text-[var(--brand-primary-dark)] whitespace-nowrap`}>
              {b.isGst ? "Tax Invoice" : "Invoice"}
            </p>
            <p className="font-mono text-black/60">#{o.id}</p>
            <p className="mt-2 text-black/60">
              Date: <b className="text-black">{when.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</b>
            </p>
            <p className="text-black/60">
              Time: <b className="text-black">{when.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</b>
            </p>
            <p className="text-black/60">
              Type: <b className="text-black">{o.source === "ONLINE" ? "Online" : "Offline"} sale</b>
            </p>
          </div>
        </div>

        <div className="py-4 border-b border-black/10">
          <p className="text-[10px] font-bold uppercase tracking-wider text-black/45">Customer</p>
          <p className="font-bold">{o.customer_name}</p>
          {phone && <p className="text-black/60">+91 {phone}</p>}
        </div>

        <table className="w-full my-4">
          <thead>
            <tr className="border-b border-black/10 text-[10px] uppercase tracking-wider text-black/50">
              <th className="py-2 text-left w-8">#</th>
              <th className="py-2 text-left">Item description</th>
              <th className="py-2 text-center">Qty</th>
              <th className="py-2 text-right">Rate (₹)</th>
              <th className="py-2 text-right">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            {b.items.map((i, k) => (
              <tr key={k} className="border-b border-black/5">
                <td className="py-2 text-black/50">{k + 1}</td>
                <td className="py-2 font-semibold">
                  {i.snapshot_name}
                  {i.snapshot_desc && <span className="block text-[0.85em] font-normal text-black/50">{i.snapshot_desc}</span>}
                </td>
                <td className="py-2 text-center">{i.quantity}</td>
                <td className="py-2 text-right font-mono">{i.snapshot_price.toFixed(2)}</td>
                <td className="py-2 text-right font-mono font-bold">{(i.snapshot_price * i.quantity).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex flex-wrap justify-between gap-6 pt-2">
          <div className="flex-1 min-w-[200px] text-black/60">
            <p className="font-bold text-black/70">Please note:</p>
            {o.advance_order_id ? (
              <>
                <p>• This bill completes advance order {o.advance_order_id}.</p>
                <p>• The advance and the balance are shown with how each was paid.</p>
              </>
            ) : (
              <p>• Goods once sold can be exchanged as per store policy.</p>
            )}
            {b.isGst && <p>• GST is charged at {b.gstRate}% (CGST {b.split.rate}% + SGST {b.split.rate}%).</p>}
          </div>
          <div className="w-full sm:w-80 space-y-1.5">
            {totals.map(([l, r]) => (
              <Row key={l} l={l} r={r} />
            ))}
            <Row l="Order total" r={inr(o.grand_total)} bold />
            <div className="border-t border-black/10 my-1" />
            {payments.map((p, k) => (
              <Row key={k} l={p.label} r={inr(p.amount)} d={p.detail} />
            ))}
            {cashTendered > 0 && (
              <>
                <Row l="Cash received" r={inr(cashTendered)} />
                <Row l="Change returned" r={inr(cashTendered - o.grand_total)} />
              </>
            )}
            <div className="border-t-2 border-[var(--brand-primary)] pt-2 mt-2">
              <Row l="TOTAL PAID" r={inr(o.grand_total)} big />
              <Row l="Balance due" r={inr(0)} />
            </div>
          </div>
        </div>

        <div className="flex justify-between items-end mt-10 pt-4 border-t border-black/10 text-black/50">
          <p>Thank you for your visit! • {shop.shopName}</p>
          <div className="text-right">
            <div className="w-40 border-t border-black/30 mb-1" />
            <p className="font-bold text-black/70">Authorised signatory</p>
            <p>For {shop.shopName}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ l, r, d, bold, big }: { l: string; r: string; d?: string; bold?: boolean; big?: boolean }) {
  return (
    <div className={big ? "text-lg font-black text-[var(--brand-primary-dark)]" : bold ? "font-black" : "text-black/70"}>
      <div className="flex justify-between items-baseline gap-3">
        <span>{l}</span>
        <span className="font-mono whitespace-nowrap">{r}</span>
      </div>
      {d && <p className="text-[0.82em] text-black/45 -mt-0.5">{d}</p>}
    </div>
  );
}
