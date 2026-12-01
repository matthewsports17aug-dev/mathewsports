// WhatsApp message text for bills and advance orders: a friendly message with
// the full split-up — items, subtotal, manual discount, GST % and amount with
// CGST/SGST, delivery charges, total, how it was paid (each part of a split),
// change returned — and a link to the invoice copy.
import { balanceDue, cgstSgst, modeLabel, sumPayments, type AdvanceOrder, type PaymentMode } from "@/lib/payments";

/** The shop as it should appear in the message (from Settings → Store details). */
export type MessageShop = {
  shopName: string;
  shopPhone?: string;
  phone?: string;
  address?: string;
  instagram?: string;
};

const rs = (v: number) => "₹" + (v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const when = (iso?: string) => {
  const d = iso ? new Date(iso) : new Date();
  return `${d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" })}, ${d.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })}`;
};
const firstName = (n?: string) => {
  const name = (n || "").trim();
  return name && name.toLowerCase() !== "guest" ? name.split(/\s+/)[0] : "";
};

type Item = { name: string; qty: number; price: number };

function header(shop: MessageShop, customerName: string | undefined, intro: string): string[] {
  const fn = firstName(customerName);
  return [`✨ *${shop.shopName}* ✨`, "", `Hi${fn ? ` ${fn}` : ""} 👋`, intro, ""];
}

function chargesBlock(c: {
  items: Item[];
  subtotal: number;
  discount: number;
  discountType?: "PERCENT" | "FIXED";
  discountValue?: number;
  gstPercentage: number;
  gstAmount: number;
  deliveryFee: number;
}): string[] {
  const lines = [`🛍️ *Items Purchased*`];
  c.items.forEach((i, k) => lines.push(`${k + 1}. ${i.name} × ${i.qty} @ ${rs(i.price)} = ${rs(i.price * i.qty)}`));
  lines.push("", `🧮 *Bill Calculation*`, `▫️ Subtotal: ${rs(c.subtotal)}`);
  if (c.discount > 0) {
    lines.push(`🏷️ Discount${c.discountType === "PERCENT" && c.discountValue ? ` (${c.discountValue}%)` : ""}: -${rs(c.discount)}`);
  }
  if (c.gstAmount > 0) {
    const g = cgstSgst(c.gstPercentage, c.gstAmount);
    lines.push(`🧾 GST @ ${c.gstPercentage}%: ${rs(c.gstAmount)}`);
    lines.push(`      ↳ CGST @ ${g.rate}%: ${rs(g.cgst)}`);
    lines.push(`      ↳ SGST @ ${g.rate}%: ${rs(g.sgst)}`);
  }
  if (c.deliveryFee > 0) lines.push(`🚚 Delivery Charges: ${rs(c.deliveryFee)}`);
  return lines;
}

function modeLines(p: { mode: PaymentMode; cash: number; gpay: number; card: number }, indent = "      "): string[] {
  if (p.mode !== "SPLIT") return [];
  const out: string[] = [];
  if (p.cash) out.push(`${indent}💵 Cash: ${rs(p.cash)}`);
  if (p.gpay) out.push(`${indent}📱 QR / GPay (UPI): ${rs(p.gpay)}`);
  if (p.card) out.push(`${indent}💳 Card: ${rs(p.card)}`);
  return out;
}

const modeEmoji = (m: PaymentMode) => (m === "CASH" ? "💵" : m === "GPAY" ? "📱" : m === "CARD" ? "💳" : "🔀");

function footer(shop: MessageShop, link: string, linkLabel: string): string[] {
  const lines = ["", `📄 *${linkLabel}*`, `👉 ${link}`, "(open to view, download as PDF or print)", "", `🙏 Thank you for shopping with *${shop.shopName}*!`];
  const contact = shop.shopPhone || shop.phone;
  if (contact) lines.push(`📞 ${contact}`);
  if (shop.address) lines.push(`📍 ${shop.address}`);
  if (shop.instagram) lines.push(`📸 Instagram: @${shop.instagram.replace(/^@/, "")}`);
  return lines;
}

/** A completed bill (a sale, or the invoice that completed an advance order). */
export function billMessage(b: {
  shop: MessageShop;
  customerName?: string;
  date?: string;
  id: string;
  isGst: boolean;
  items: Item[];
  subtotal: number;
  discount: number;
  discountType?: "PERCENT" | "FIXED";
  discountValue?: number;
  gstPercentage: number;
  gstAmount: number;
  deliveryFee: number;
  grandTotal: number;
  paymentMode: PaymentMode;
  split?: { cash: number; gpay: number; card: number };
  /** Cash handed over (shows change returned when more than the total). */
  amountReceived?: number;
  advancePaid?: number;
  advanceOrderId?: string | null;
  link: string;
}): string {
  const lines = [
    ...header(b.shop, b.customerName, `Thank you for your purchase! Here is your ${b.isGst ? "GST invoice" : "bill"} 😊`),
    `🧾 *${b.isGst ? "Tax Invoice" : "Invoice"} No:* ${b.id}`,
    `📅 *Date:* ${when(b.date)}`,
    "",
    ...chargesBlock(b),
    "━━━━━━━━━━━━━━",
    `💰 *Total Amount: ${rs(b.grandTotal)}*`,
    "━━━━━━━━━━━━━━",
    "",
    `💳 *Payment Details*`,
  ];
  if (b.advancePaid && b.advancePaid > 0) {
    lines.push(`⏳ Advance Paid Earlier${b.advanceOrderId ? ` (${b.advanceOrderId})` : ""}: ${rs(b.advancePaid)}`);
    lines.push(`✅ Balance Paid Now: ${rs(b.grandTotal - b.advancePaid)}`);
  }
  const split = b.split ?? { cash: 0, gpay: 0, card: 0 };
  lines.push(`${modeEmoji(b.paymentMode)} Mode: ${modeLabel(b.paymentMode)}`, ...modeLines({ mode: b.paymentMode, ...split }));
  if (b.paymentMode === "CASH" && b.amountReceived && b.amountReceived > b.grandTotal) {
    lines.push(`💵 Cash Received: ${rs(b.amountReceived)}`, `🔁 Change Returned: ${rs(b.amountReceived - b.grandTotal)}`);
  }
  lines.push(`✅ *Paid in Full: ${rs(b.grandTotal)}*`);
  lines.push(...footer(b.shop, b.link, "Your Invoice Copy"));
  return lines.join("\n");
}

/** An advance order: booked (deposit) or completed (paid in full). */
export function advanceMessage(o: AdvanceOrder, shop: MessageShop, link: string, invoiceId?: string | null): string {
  const completed = o.status === "COMPLETED" || Boolean(invoiceId);
  const paid = sumPayments(o.payments);
  const lines = [
    ...header(
      shop,
      o.customer_name,
      completed
        ? "Your advance order is paid in full — thank you! 🎉"
        : o.status === "CANCELLED"
          ? "Your advance order has been cancelled."
          : "Your advance order is confirmed! We've received your deposit 😊",
    ),
    `🧾 *Advance Order No:* ${o.id}`,
  ];
  const inv = invoiceId ?? o.finalized_order_id;
  if (inv) lines.push(`🧾 *Invoice No:* ${inv}`);
  lines.push(`📅 *Booked On:* ${when(o.created_at)}`);
  if (o.delivery_date) {
    lines.push(`🚚 *Delivery Date:* ${new Date(`${o.delivery_date}T00:00:00`).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" })}`);
  }
  lines.push(
    "",
    ...chargesBlock({
      items: o.items,
      subtotal: o.subtotal,
      discount: o.discount_amount,
      discountType: o.discount_type,
      discountValue: o.discount_value,
      gstPercentage: o.is_gst ? o.gst_percentage : 0,
      gstAmount: o.is_gst ? o.gst_amount : 0,
      deliveryFee: o.delivery_fee,
    }),
    "━━━━━━━━━━━━━━",
    `💰 *Order Total: ${rs(o.total_amount)}*`,
    "━━━━━━━━━━━━━━",
    "",
    `💳 *Payment Details*`,
  );
  for (const p of o.payments) {
    if (p.kind === "BALANCE" && p.manual_discount > 0) lines.push(`🏷️ Discount at Collection: -${rs(p.manual_discount)}`);
    lines.push(`${p.kind === "DEPOSIT" ? "⏳ Advance Paid" : "✅ Balance Paid"}: ${rs(p.amount)} — ${modeEmoji(p.mode)} ${modeLabel(p.mode)}`, ...modeLines(p));
  }
  lines.push(`🧮 *Total Paid: ${rs(paid.amount)}*`);
  if (!completed && o.status !== "CANCELLED") lines.push(`🔔 *Balance Due: ${rs(balanceDue(o))}* (payable on delivery)`);
  lines.push(...footer(shop, link, completed ? "Your Invoice Copy" : "Your Advance Receipt Copy"));
  return lines.join("\n");
}
