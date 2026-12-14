"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  IndianRupee,
  Loader2,
  MessageCircle,
  Package,
  Printer,
  Download,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  balanceDiscount,
  balanceDue,
  cgstSgst,
  describePayment,
  type AdvanceOrder,
  type AdvanceStatus,
} from "@/lib/payments";
import PaymentPicker, { initialPayState, payStateError, splitParts, splitTotal, type PayState } from "./payment-picker";
import BillGeneratedModal from "@/app/_terminals/bill-generated-modal";
import { advanceMessage } from "@/lib/whatsapp-message";
import { PrintSettingsModal, fmtDate, inr, shareOnWhatsApp, type AdvanceActions, type AdvanceBranch } from "./shared";

type Period = "all" | "today" | "week" | "month" | "year" | "custom";
type StatusFilter = "ALL" | AdvanceStatus;

const STATUS_STYLE: Record<AdvanceStatus, string> = {
  PENDING: "bg-amber-500/10 text-amber-700",
  READY: "bg-sky-500/10 text-sky-700",
  COMPLETED: "bg-[#10B981]/10 text-[#10B981]",
  CANCELLED: "bg-black/5 text-black/50",
};

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export default function AdvanceOrdersPanel({
  branch,
  actions,
  role,
  onInvoiceCreated,
  refreshKey,
}: {
  branch: AdvanceBranch;
  actions: AdvanceActions;
  role: "admin" | "staff";
  /** Called after a balance is collected, so history and analytics reload. */
  onInvoiceCreated: () => void;
  /** Bump to reload (e.g. after a new advance order is booked). */
  refreshKey?: number;
}) {
  const [orders, setOrders] = useState<AdvanceOrder[] | null>(null);
  const [error, setError] = useState("");
  const [period, setPeriod] = useState<Period>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [qId, setQId] = useState("");
  const [qName, setQName] = useState("");
  const [qPhone, setQPhone] = useState("");
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [viewing, setViewing] = useState<AdvanceOrder | null>(null);
  const [collecting, setCollecting] = useState<AdvanceOrder | null>(null);
  const [printUrl, setPrintUrl] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; body: string; label: string; run: () => Promise<void> } | null>(null);

  const reload = useCallback(
    () =>
      actions
        .list()
        .then((d) => {
          setOrders(d);
          setError("");
        })
        .catch((e) => {
          console.error(e);
          setError("Couldn't load advance orders.");
        }),
    [actions],
  );

  useEffect(() => {
    reload();
  }, [reload, refreshKey]);

  const inPeriod = useCallback(
    (iso: string) => {
      const d = new Date(iso);
      const now = new Date();
      if (period === "today") return localDay(d) === localDay(now);
      if (period === "week") {
        const start = new Date(now);
        start.setDate(now.getDate() - ((now.getDay() + 6) % 7));
        start.setHours(0, 0, 0, 0);
        return d >= start;
      }
      if (period === "month") return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      if (period === "year") return d.getFullYear() === now.getFullYear();
      if (period === "custom") {
        const day = localDay(d);
        return (!from || day >= from) && (!to || day <= to);
      }
      return true;
    },
    [period, from, to],
  );

  const inRange = useMemo(() => (orders ?? []).filter((o) => inPeriod(o.created_at)), [orders, inPeriod]);
  const shown = useMemo(() => {
    const has = (v: string, q: string) => !q.trim() || v.toLowerCase().includes(q.trim().toLowerCase());
    return inRange.filter(
      (o) => (status === "ALL" || o.status === status) && has(o.id, qId) && has(o.customer_name, qName) && has(o.customer_phone, qPhone),
    );
  }, [inRange, qId, qName, qPhone, status]);

  const exportCsv = () => {
    const cell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = [
      ["Deposit ID", "Date", "Time", "Customer Name", "Mobile Number", "Total", "Paid", "Balance", "Delivery", "Status", "Invoice"],
      ...shown.map((o) => {
        const d = new Date(o.created_at);
        const paid = o.payments.reduce((t, p) => t + p.amount, 0);
        return [
          o.id,
          d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" }),
          d.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }),
          o.customer_name,
          o.customer_phone,
          o.total_amount,
          paid,
          o.status === "PENDING" || o.status === "READY" ? balanceDue(o) : 0,
          o.delivery_date ?? "",
          o.status,
          o.finalized_order_id ?? "",
        ];
      }),
    ];
    const blob = new Blob([rows.map((r) => r.map(cell).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `advance-orders-${new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const open = inRange.filter((o) => o.status === "PENDING" || o.status === "READY");
  const stats = {
    outstanding: open.reduce((t, o) => t + balanceDue(o), 0),
    ready: inRange.filter((o) => o.status === "READY").length,
    completed: inRange.filter((o) => o.status === "COMPLETED").length,
  };

  const run = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    try {
      await fn();
      await reload();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusyId(null);
    }
  };

  const whatsapp = (o: AdvanceOrder) =>
    shareOnWhatsApp(o.customer_phone, advanceMessage(o, branch, `${window.location.origin}${branch.receiptBase}/${o.id}`).split("\n"));

  return (
    <div className="flex-1 flex flex-col max-w-[1400px] mx-auto w-full pb-8 pr-2 animate-in fade-in duration-300">
      {/* Header Panel — same layout as Order History */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 mb-6">
        <div>
          <h2 className="text-[28px] font-black text-[#000000] tracking-tight whitespace-nowrap">Advance Orders</h2>
          <p className="text-xs text-[#000000] font-semibold mt-1 whitespace-nowrap">Manage deposits and collect balances</p>
        </div>
        <div className="phone-row flex flex-wrap items-center gap-3 w-full lg:w-auto">
          <div className="flex flex-wrap items-center bg-[#FFFFFF] border border-black/10 rounded-xl p-1 gap-1 max-w-full">
            <span className="text-[9px] font-bold text-[#000000] uppercase tracking-wider px-2">Period:</span>
            {(["all", "today", "week", "month", "year"] as const).map((p) => (
              <button
                key={p}
                onClick={() => {
                  setPeriod(p);
                  setFrom("");
                  setTo("");
                }}
                className={`px-3 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                  period === p ? "bg-[var(--brand-primary-dark)] text-[var(--brand-on-primary)] shadow-sm" : "text-[#000000] hover:bg-[#000000]/5"
                }`}
              >
                {p === "all" ? "All Time" : p === "today" ? "Today" : p === "week" ? "This Week" : p === "month" ? "This Month" : "This Year"}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center border rounded-xl px-3 py-1.5 gap-2 shadow-sm bg-white border-black/10 min-w-0">
            <div className="flex items-center gap-1">
              <span className="text-[9px] font-bold uppercase tracking-wider text-[#000000]">From:</span>
              <input
                type="date"
                value={from}
                onChange={(e) => {
                  setPeriod("custom");
                  setFrom(e.target.value);
                }}
                className="text-xs font-bold bg-transparent border-none outline-none focus:ring-0 cursor-pointer text-[#000000] w-[115px]"
              />
            </div>
            <div className="flex items-center gap-1">
              <span className="text-[9px] font-bold uppercase tracking-wider text-[#000000]">To:</span>
              <input
                type="date"
                value={to}
                onChange={(e) => {
                  setPeriod("custom");
                  setTo(e.target.value);
                }}
                className="text-xs font-bold bg-transparent border-none outline-none focus:ring-0 cursor-pointer text-[#000000] w-[115px]"
              />
            </div>
          </div>
          <button
            onClick={exportCsv}
            className="flex items-center gap-1.5 px-4 py-2 border-2 border-[var(--brand-primary)] bg-transparent text-[var(--brand-primary)] hover:bg-[var(--brand-primary)] hover:text-[var(--brand-on-primary)] rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-200 cursor-pointer shadow-sm"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Stat cards */}
      <div className="phone-line grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <Stat label="Outstanding balance" value={inr(stats.outstanding)} icon={<IndianRupee className="w-5 h-5 text-[#DC2626]" />} tone="bg-[#FEE2E2]" />
        <Stat label="Ready for collection" value={String(stats.ready)} icon={<Package className="w-5 h-5 text-[#2563EB]" />} tone="bg-[#DBEAFE]" />
        <Stat label="Completed deposits" value={String(stats.completed)} icon={<CheckCircle2 className="w-5 h-5 text-[#16A34A]" />} tone="bg-[#DCFCE7]" />
      </div>

      {/* Search and Filters Bar — same as Order History */}
      <div className="bg-white border-2 border-black/10 rounded-xl p-4 mb-6 shadow-sm">
        <div className="phone-line grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 w-full">
          <div>
            <label className="block text-[9px] font-bold text-[#000000] uppercase tracking-wider mb-1">Search Deposit ID</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#000000] absolute left-3 top-1/2 -translate-y-1/2" />
              <input type="text" placeholder="e.g. DEP-..." value={qId} onChange={(e) => setQId(e.target.value)} className="w-full bg-[#FFFFFF]/30 border border-black/10 focus:border-[var(--brand-primary)] rounded-lg pl-8 pr-3 py-1.5 text-xs font-semibold text-[#000000] focus:outline-none" />
            </div>
          </div>
          <div>
            <label className="block text-[9px] font-bold text-[#000000] uppercase tracking-wider mb-1">Customer Name</label>
            <input type="text" placeholder="Search name..." value={qName} onChange={(e) => setQName(e.target.value)} className="w-full bg-[#FFFFFF]/30 border border-black/10 focus:border-[var(--brand-primary)] rounded-lg px-3 py-1.5 text-xs font-semibold text-[#000000] focus:outline-none" />
          </div>
          <div>
            <label className="block text-[9px] font-bold text-[#000000] uppercase tracking-wider mb-1">Customer Phone</label>
            <input type="text" placeholder="Search phone..." value={qPhone} onChange={(e) => setQPhone(e.target.value)} className="w-full bg-[#FFFFFF]/30 border border-black/10 focus:border-[var(--brand-primary)] rounded-lg px-3 py-1.5 text-xs font-semibold text-[#000000] focus:outline-none" />
          </div>
          <div>
            <label className="block text-[9px] font-bold text-[#000000] uppercase tracking-wider mb-1">Order Status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} className="w-full bg-[#FFFFFF]/30 border border-black/10 focus:border-[var(--brand-primary)] rounded-lg px-3 py-1.5 text-xs font-bold text-[#000000] focus:outline-none cursor-pointer">
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="READY">Ready</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
        </div>
      </div>

      {error && <p className="mb-4 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm font-semibold">{error}</p>}

      {/* Table */}
      <div className="bg-[#FFFFFF] border-2 border-black/10 rounded-xl shadow-sm overflow-x-auto">
        <table className="row-table w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#FFFFFF] border-b border-black/10">
              {["Deposit ID", "Date & Time", "Customer Name", "Mobile Number", "Total Due", "Delivery"].map((h) => (
                <th key={h} className="px-3 py-4 text-[10px] font-bold text-[#000000] uppercase tracking-widest whitespace-nowrap">{h}</th>
              ))}
              <th className="px-3 py-4 text-[10px] font-bold text-[#000000] uppercase tracking-widest text-right">Status</th>
            </tr>
          </thead>
          <tbody>
            {orders === null ? (
              <tr>
                <td colSpan={7} className="p-10 text-center"><Loader2 className="w-5 h-5 animate-spin inline text-black/40" /></td>
              </tr>
            ) : shown.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-10 text-center text-sm font-semibold text-black/45">
                  No advance orders {status !== "ALL" || qId || qName || qPhone ? "match these filters" : "yet — use “Save as Advance Order” on the billing panel"}.
                </td>
              </tr>
            ) : (
              shown.map((o) => {
                const paid = o.payments.reduce((t, p) => t + p.amount, 0);
                const isOpen = o.status === "PENDING" || o.status === "READY";
                const busy = busyId === o.id;
                return (
                  <tr key={o.id} className="border-b border-transparent hover:bg-[#FFFFFF] transition-colors">
                    <td className="px-3 py-4 text-xs font-semibold text-[#000000] whitespace-nowrap">{o.id}</td>
                    <td className="px-3 py-4 text-xs font-bold text-[#000000] whitespace-nowrap">
                      {new Date(o.created_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" })}
                      <span className="block text-[10px] font-semibold text-black/60">
                        {new Date(o.created_at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </td>
                    <td className="px-3 py-4 text-xs font-bold text-[#000000]">{o.customer_name}</td>
                    <td className="px-3 py-4 text-xs font-mono font-bold text-[#000000]">{o.customer_phone || "-"}</td>
                    <td className="px-3 py-4 whitespace-nowrap">
                      <p className="text-sm font-black text-[var(--brand-primary)]">{inr(o.total_amount)}</p>
                      <p className="text-[10px] font-semibold text-emerald-700">Paid {inr(paid)}</p>
                      {o.status !== "COMPLETED" && <p className="text-[10px] font-semibold text-red-600">Balance {inr(o.status === "CANCELLED" ? 0 : balanceDue(o))}</p>}
                    </td>
                    <td className="px-3 py-4 text-xs font-bold text-[var(--brand-primary-dark)] whitespace-nowrap">
                      <input
                        type="date"
                        value={o.delivery_date ?? ""}
                        disabled={busy}
                        title="Change delivery date"
                        aria-label={`Delivery date for ${o.id}`}
                        onChange={(e) => {
                          const v = e.target.value || null;
                          run(o.id, () => actions.setDeliveryDate(o.id, v));
                        }}
                        className="w-[124px] bg-white border border-black/10 hover:border-[var(--brand-primary)] focus:border-[var(--brand-primary)] rounded-lg px-2 py-1 text-xs font-bold text-[var(--brand-primary-dark)] outline-none cursor-pointer disabled:opacity-50"
                      />
                    </td>
                    <td className="px-3 py-4">
                      <div className="max-md:flex max-md:items-center max-md:justify-end max-md:gap-1.5">
                      <div className="flex items-center justify-end gap-2 md:mb-1.5">
                        {o.finalized_order_id && (
                          <a href={`${branch.invoiceBase}/${o.finalized_order_id}`} target="_blank" rel="noreferrer" className="text-[9px] font-semibold text-black/50 hover:underline whitespace-nowrap">
                            {o.finalized_order_id}
                          </a>
                        )}
                        {isOpen ? (
                          <select
                            value={o.status}
                            disabled={busy}
                            title="Change status"
                            aria-label={`Status of ${o.id}`}
                            onChange={(e) => {
                              const next = e.target.value;
                              e.target.value = o.status; // the list reloads with the real status
                              if (next === "PENDING" || next === "READY") run(o.id, () => actions.setStatus(o.id, next));
                              else if (next === "COMPLETED") setCollecting(o);
                              else if (next === "CANCELLED")
                                setConfirm({
                                  title: "Cancel this advance order?",
                                  body: `${o.id} for ${o.customer_name} will be marked cancelled. The ${inr(o.deposit_amount)} deposit stays on record — refund it separately if needed.`,
                                  label: "Cancel order",
                                  run: () => run(o.id, () => actions.cancel(o.id)),
                                });
                            }}
                            className={`pl-3 pr-1 py-1 rounded text-[10px] font-bold uppercase tracking-wider border-0 outline-none cursor-pointer disabled:opacity-50 ${STATUS_STYLE[o.status]}`}
                          >
                            <option value="PENDING">Pending</option>
                            <option value="READY">Ready</option>
                            <option value="COMPLETED">Completed</option>
                            <option value="CANCELLED">Cancelled</option>
                          </select>
                        ) : (
                          <span className={`inline-block px-3 py-1 rounded text-[10px] font-bold uppercase tracking-wider whitespace-nowrap ${STATUS_STYLE[o.status]}`}>{o.status}</span>
                        )}
                      </div>
                      <div className="flex flex-nowrap items-center justify-end gap-1.5">
                        <IconBtn title="Send on WhatsApp" tone="bg-emerald-50 text-emerald-700" onClick={() => whatsapp(o)}><MessageCircle className="w-4 h-4" /></IconBtn>
                        <IconBtn title={o.status === "COMPLETED" ? "Open final bill" : "Open advance receipt"} tone="bg-[var(--brand-tint)] text-[var(--brand-primary-dark)]" onClick={() => setPreview(`${branch.receiptBase}/${o.id}`)}><FileText className="w-4 h-4" /></IconBtn>
                        <IconBtn title="Print" tone="bg-black/5 text-black/70" onClick={() => setPrintUrl(`${branch.receiptBase}/${o.id}`)}><Printer className="w-4 h-4" /></IconBtn>
                        <IconBtn title="View details" tone="bg-black/5 text-black/70" onClick={() => setViewing(o)}><Eye className="w-4 h-4" /></IconBtn>
                        {isOpen && (
                          <IconBtn title="Receive balance" tone="bg-emerald-100 text-emerald-800" onClick={() => setCollecting(o)}><IndianRupee className="w-4 h-4" /></IconBtn>
                        )}
                        {role === "admin" && (
                          <IconBtn
                            title="Delete"
                            tone="bg-red-50 text-red-600"
                            onClick={() =>
                              setConfirm({
                                title: "Delete this advance order?",
                                body: `${o.id} will be permanently removed.${o.finalized_order_id ? ` Its invoice ${o.finalized_order_id} is kept.` : ""} This can't be undone.`,
                                label: "Delete",
                                run: () => run(o.id, () => actions.remove(o.id)),
                              })
                            }
                          >
                            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                          </IconBtn>
                        )}
                      </div>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {viewing && (
        <DetailsModal
          order={viewing}
          onClose={() => setViewing(null)}
        />
      )}
      {collecting && (
        <ReceiveBalanceModal
          order={collecting}
          actions={actions}
          onClose={() => setCollecting(null)}
          onDone={async () => {
            await reload();
            onInvoiceCreated();
          }}
          branch={branch}
          onPrintUrl={setPrintUrl}
          onView={setPreview}
        />
      )}
      {printUrl && <PrintSettingsModal url={printUrl} onClose={() => setPrintUrl(null)} />}
      {preview && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[400] flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-150" onClick={() => setPreview(null)}>
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl h-[92vh] sm:h-[88vh] flex flex-col overflow-hidden border border-neutral-300" onClick={(e) => e.stopPropagation()}>
            <div className="px-4 py-2.5 flex justify-between items-center bg-neutral-900 text-white shrink-0">
              <h3 className="font-bold text-xs uppercase tracking-wider flex items-center gap-2">
                <Printer className="w-3.5 h-3.5 text-neutral-300" /> Invoice preview • #{preview.split("/").pop()}
              </h3>
              <div className="flex items-center gap-2">
                <button onClick={() => setPrintUrl(preview)} className="text-[11px] font-semibold text-neutral-300 hover:text-white px-2.5 py-1 bg-white/10 hover:bg-white/20 rounded cursor-pointer">
                  Print
                </button>
                <a href={preview} target="_blank" rel="noopener noreferrer" className="text-[11px] font-semibold text-neutral-300 hover:text-white px-2.5 py-1 bg-white/10 hover:bg-white/20 rounded">
                  Open full page ↗
                </a>
                <button onClick={() => setPreview(null)} className="w-7 h-7 flex items-center justify-center bg-white/10 hover:bg-white/20 rounded cursor-pointer" aria-label="Close preview">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe src={preview} className="flex-1 w-full border-none bg-neutral-100" title={`Preview ${preview.split("/").pop()}`} />
          </div>
        </div>
      )}
      {confirm && (
        <div className="fixed inset-0 z-[130] bg-black/50 flex items-center justify-center p-4" onClick={() => setConfirm(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-black">{confirm.title}</h3>
            <p className="mt-2 text-sm text-black/60">{confirm.body}</p>
            <div className="flex justify-end gap-2 mt-6">
              <button onClick={() => setConfirm(null)} className="px-4 py-2 rounded-lg text-xs font-bold uppercase hover:bg-black/5 cursor-pointer">Keep</button>
              <button
                onClick={async () => {
                  const c = confirm;
                  setConfirm(null);
                  await c.run();
                }}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold uppercase cursor-pointer"
              >
                {confirm.label}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, icon, tone }: { label: string; value: string; icon: React.ReactNode; tone: string }) {
  return (
    <div className="bg-white border border-black/10 rounded-xl p-4 shadow-sm flex justify-between items-center">
      <div>
        <p className="text-[10px] font-bold text-[var(--brand-primary-dark)] uppercase tracking-wider">{label}</p>
        <p className="text-xl font-black text-black tabular-nums">{value}</p>
      </div>
      <span className={`w-10 h-10 rounded-lg flex items-center justify-center ${tone}`}>{icon}</span>
    </div>
  );
}

function IconBtn({ title, tone, onClick, children }: { title: string; tone: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} title={title} aria-label={title} className={`w-8 h-8 rounded-md flex items-center justify-center hover:brightness-95 transition-colors cursor-pointer ${tone}`}>
      {children}
    </button>
  );
}

function Totals({ o }: { o: AdvanceOrder }) {
  const g = cgstSgst(o.gst_percentage, o.gst_amount);
  return (
    <div className="rounded-xl border border-black/10 p-3 text-xs space-y-1">
      <Line k="Subtotal" v={inr(o.subtotal)} />
      {o.discount_amount > 0 && (
        <Line k={`Discount${o.discount_type === "PERCENT" ? ` (${o.discount_value}%)` : ""}`} v={`− ${inr(o.discount_amount)}`} />
      )}
      {o.is_gst && (
        <>
          <Line k={`CGST (${g.rate}%)`} v={inr(g.cgst)} />
          <Line k={`SGST (${g.rate}%)`} v={inr(g.sgst)} />
        </>
      )}
      {o.delivery_fee > 0 && <Line k="Delivery" v={inr(o.delivery_fee)} />}
      <div className="flex justify-between pt-1.5 mt-1 border-t border-black/10 font-black text-sm">
        <span>Order total</span>
        <span>{inr(o.total_amount)}</span>
      </div>
    </div>
  );
}

const Line = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-3">
    <span className="text-black/60 font-semibold">{k}</span>
    <span className="font-bold">{v}</span>
  </div>
);

function Header({ o, title, onClose }: { o: AdvanceOrder; title: string; onClose: () => void }) {
  return (
    <div className="flex items-start justify-between pb-4 border-b border-black/5">
      <div>
        <p className="font-mono text-[11px] font-bold text-[var(--brand-primary-dark)]">{o.id}</p>
        <h2 className="text-xl font-black tracking-tight">{title}</h2>
      </div>
      <button onClick={onClose} className="w-8 h-8 rounded-lg hover:bg-black/5 flex items-center justify-center cursor-pointer" aria-label="Close">
        <X className="w-5 h-5" />
      </button>
    </div>
  );
}

function Customer({ o }: { o: AdvanceOrder }) {
  return (
    <div className="rounded-xl bg-black/[0.03] border border-black/5 p-3">
      <p className="text-[10px] font-black uppercase tracking-wider text-[var(--brand-primary-dark)]">Customer</p>
      <p className="text-sm font-bold">{o.customer_name}</p>
      {o.customer_phone && <p className="text-xs font-semibold text-[var(--brand-primary-dark)]">{o.customer_phone}</p>}
    </div>
  );
}

function Items({ o }: { o: AdvanceOrder }) {
  return (
    <div className="rounded-xl border border-black/10 divide-y divide-black/5">
      {o.items.map((i, k) => (
        <div key={k} className="flex justify-between items-center px-3 py-2">
          <div>
            <p className="text-sm font-bold">{i.name}</p>
            <p className="text-[11px] text-[var(--brand-primary-dark)]">Qty: {i.qty} × {inr(i.price)}</p>
          </div>
          <span className="text-sm font-black">{inr(i.price * i.qty)}</span>
        </div>
      ))}
    </div>
  );
}

function Triple({ total, paid, balance }: { total: number; paid: number; balance: number }) {
  return (
    <div className="grid grid-cols-3 gap-2 text-center">
      <div className="rounded-xl bg-black/[0.04] border border-black/10 py-2.5">
        <p className="text-[10px] font-black uppercase text-black/60">Total</p>
        <p className="text-base font-black">{inr(total)}</p>
      </div>
      <div className="rounded-xl bg-emerald-50 border border-emerald-200 py-2.5">
        <p className="text-[10px] font-black uppercase text-emerald-700">Paid</p>
        <p className="text-base font-black text-emerald-800">{inr(paid)}</p>
      </div>
      <div className="rounded-xl bg-red-50 border border-red-200 py-2.5">
        <p className="text-[10px] font-black uppercase text-red-700">Balance</p>
        <p className="text-base font-black text-red-800">{inr(balance)}</p>
      </div>
    </div>
  );
}

function DetailsModal({ order: o, onClose }: { order: AdvanceOrder; onClose: () => void }) {
  const paid = o.payments.reduce((t, p) => t + p.amount, 0);
  return (
    <div className="fixed inset-0 z-[110] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl p-6 space-y-4 max-h-[92vh] overflow-y-auto animate-in zoom-in-95 duration-150" onClick={(e) => e.stopPropagation()}>
        <Header o={o} title="Advance order details" onClose={onClose} />
        <Customer o={o} />
        <Items o={o} />
        <Totals o={o} />
        <Triple total={o.total_amount} paid={paid} balance={o.status === "PENDING" || o.status === "READY" ? balanceDue(o) : 0} />
        <div className="rounded-xl border border-black/10 p-3 space-y-2">
          <p className="text-[10px] font-black uppercase tracking-wider text-black/50">Payments</p>
          {o.payments.map((p, k) => (
            <div key={k} className="text-xs">
              <div className="flex justify-between font-bold">
                <span>{p.kind === "DEPOSIT" ? "Advance" : "Balance"} · {describePayment(p)}</span>
                <span>{inr(p.amount)}</span>
              </div>
              <p className="text-[10px] text-black/45">
                {new Date(p.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}
                {p.manual_discount > 0 && ` · manual discount ${inr(p.manual_discount)}`}
              </p>
            </div>
          ))}
        </div>
        {(o.delivery_date || o.notes) && (
          <div className="text-xs space-y-1">
            {o.delivery_date && <p className="font-bold text-[var(--brand-primary-dark)]">Delivery: {fmtDate(o.delivery_date)}</p>}
            {o.notes && <p className="text-black/60">Notes: {o.notes}</p>}
          </div>
        )}
      </div>
    </div>
  );
}

function ReceiveBalanceModal({
  order: o,
  actions,
  onClose,
  onDone,
  branch,
  onPrintUrl,
  onView,
}: {
  order: AdvanceOrder;
  actions: AdvanceActions;
  onClose: () => void;
  onDone: () => Promise<void>;
  branch: AdvanceBranch;
  onPrintUrl: (url: string) => void;
  onView: (url: string) => void;
}) {
  const [pay, setPay] = useState<PayState>(initialPayState);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<string | null>(null); // invoice id once collected

  const due = balanceDue(o);
  const paidSoFar = o.payments.reduce((t, p) => t + p.amount, 0);
  // The full balance is collected — no discount at this step.
  const disc = balanceDiscount(due, { type: "FIXED", value: 0 });
  const payError = payStateError(pay, disc.payable);


  const confirm = async () => {
    setError("");
    if (payError) return setError(payError);
    setBusy(true);
    try {
      const r = await actions.finalize(o.id, {
        manual: { type: "FIXED", value: 0 },
        payment: { mode: pay.mode, split: pay.mode === "SPLIT" ? splitParts(pay, disc.payable) : undefined },
      });
      setDone(r.orderId);
      await onDone();
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : "Could not record the payment.");
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    const invoiceUrl = `${branch.invoiceBase}/${done}`;
    const received = pay.mode === "SPLIT" ? splitTotal(pay) : disc.payable;
    const parts = pay.mode === "SPLIT" ? splitParts(pay, disc.payable) : null;
    return (
      <BillGeneratedModal
        bill={{
          id: done,
          isGst: o.is_gst,
          paymentMethod: pay.mode,
          grandTotal: disc.payable,
          amountReceived: received,
          split: parts ? { cash: parts.CASH ?? 0, gpay: parts.GPAY ?? 0, card: parts.CARD ?? 0 } : undefined,
          items: o.items.map((i) => ({ name: i.name, qty: i.qty, price: i.price })),
          customerPhone: o.customer_phone,
        }}
        note={`Balance for advance order ${o.id}. Advance ${inr(o.deposit_amount)} paid earlier${disc.manualAmt > 0 ? `, discount ${inr(disc.manualAmt)}` : ""} · full order ${inr(o.deposit_amount + disc.payable)}.`}
        onPrint={() => onPrintUrl(invoiceUrl)}
        onView={() => onView(invoiceUrl)}
        onWhatsApp={(phone) =>
          shareOnWhatsApp(
            phone,
            advanceMessage(
              {
                ...o,
                status: "COMPLETED",
                finalized_order_id: done,
                payments: [
                  ...o.payments,
                  {
                    kind: "BALANCE",
                    at: new Date().toISOString(),
                    mode: pay.mode,
                    cash: parts ? parts.CASH ?? 0 : pay.mode === "CASH" ? disc.payable : 0,
                    gpay: parts ? parts.GPAY ?? 0 : pay.mode === "GPAY" ? disc.payable : 0,
                    card: parts ? parts.CARD ?? 0 : pay.mode === "CARD" ? disc.payable : 0,
                    amount: disc.payable,
                    manual_discount: disc.manualAmt,
                  },
                ],
              },
              branch,
              `${window.location.origin}${invoiceUrl}`,
              done,
            ).split("\n"),
          )
        }
        onNewSale={onClose}
        newSaleLabel="Done"
      />
    );
  }

  const initial = (o.customer_name || "G").trim().charAt(0).toUpperCase();

  return (
    <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150" onClick={onClose}>
      <div
        className="w-full max-w-[500px] bg-white rounded-2xl shadow-[0_30px_80px_-20px_rgba(0,0,0,0.45)] overflow-hidden max-h-[94vh] overflow-y-auto animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 pt-5 pb-4 flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[var(--brand-tint)] text-[10px] font-black uppercase tracking-[0.12em] text-[var(--brand-primary-dark)]">
              <Clock className="w-3 h-3" /> Advance order · <span className="font-mono normal-case tracking-normal">{o.id}</span>
            </span>
            <h2 className="mt-2 text-xl font-black tracking-tight text-black leading-none">Collect balance</h2>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-black/5 hover:bg-black/10 flex items-center justify-center cursor-pointer" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pb-5 space-y-3.5">
          {/* Customer + delivery */}
          <div className="flex items-center gap-3 rounded-xl border border-black/[0.07] bg-black/[0.02] px-3 py-2.5">
            <span className="w-9 h-9 rounded-full bg-[var(--brand-primary)] text-[var(--brand-on-primary)] flex items-center justify-center text-sm font-black shrink-0">{initial}</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black text-black break-words">{o.customer_name}</p>
              <p className="text-[11px] font-semibold text-black/50">{o.customer_phone || "No phone"}</p>
            </div>
            {o.delivery_date && (
              <span className="shrink-0 text-right">
                <span className="block text-[9px] font-black uppercase tracking-wider text-black/40">Delivery</span>
                <span className="text-xs font-black text-[var(--brand-primary-dark)]">{fmtDate(o.delivery_date)}</span>
              </span>
            )}
          </div>

          {/* Items */}
          <div className="rounded-xl border border-black/[0.07] divide-y divide-black/5 max-h-28 overflow-y-auto">
            {o.items.map((i, k) => (
              <div key={k} className="flex items-center justify-between px-3 py-2 text-xs">
                <span className="font-bold text-black break-words">
                  {i.name} <span className="font-semibold text-black/40">× {i.qty}</span>
                </span>
                <span className="font-black text-black shrink-0 pl-2">{inr(i.price * i.qty)}</span>
              </div>
            ))}
          </div>

          {/* Total / Paid / Balance */}
          <div className="grid grid-cols-3 rounded-xl border border-black/[0.07] overflow-hidden text-center">
            <div className="py-2.5">
              <p className="text-[9px] font-black uppercase tracking-[0.14em] text-black/45">Order total</p>
              <p className="text-sm font-black text-black">{inr(o.total_amount)}</p>
            </div>
            <div className="py-2.5 border-x border-black/[0.07]">
              <p className="text-[9px] font-black uppercase tracking-[0.14em] text-emerald-700">Paid</p>
              <p className="text-sm font-black text-emerald-700">{inr(paidSoFar)}</p>
            </div>
            <div className="py-2.5 bg-red-50/60">
              <p className="text-[9px] font-black uppercase tracking-[0.14em] text-red-700">Balance</p>
              <p className="text-sm font-black text-red-700">{inr(due)}</p>
            </div>
          </div>

          <PaymentPicker value={pay} onChange={setPay} amount={disc.payable} label="Payment method" />

          {/* Amount to collect */}
          <div className="rounded-2xl bg-[var(--brand-tint)] border border-[var(--brand-primary)]/30 px-5 py-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-black/50">Amount to collect</p>
                <p className="mt-1 text-3xl font-black tracking-tight text-[var(--brand-primary-dark)]">{inr(disc.payable)}</p>
              </div>
              <p className="text-right text-[10px] font-semibold text-black/45 leading-snug">
                Order total after this
                <span className="block text-sm font-black text-black">{inr(paidSoFar + disc.payable)}</span>
              </p>
            </div>
          </div>

          {error && <p className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">{error}</p>}

          <button
            onClick={confirm}
            disabled={busy}
            className="w-full h-12 rounded-xl bg-gradient-to-r from-[#10B981] to-[#059669] hover:brightness-110 text-white font-black text-xs uppercase tracking-[0.15em] flex items-center justify-center gap-2 shadow-[0_10px_24px_-10px_rgba(16,185,129,0.8)] active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            Confirm final payment
          </button>
          <p className="text-center text-[10px] font-semibold text-black/40 leading-snug">
            Marks the order completed and creates one official invoice — counted as revenue today.
          </p>
        </div>
      </div>
    </div>
  );
}
