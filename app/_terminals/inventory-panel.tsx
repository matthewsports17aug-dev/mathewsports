"use client";

import { useState } from "react";
import { Check, Edit2, Plus, Search, Tag, Trash2, X } from "lucide-react";
import type { ProductCategory } from "@/lib/db";

export type InventoryProduct = { id: string; name: string; desc?: string; price?: number; categoryId?: string | null };

interface Props {
  /** false until the database has the category tables (migration 0009). */
  ready: boolean;
  categories: ProductCategory[];
  products: InventoryProduct[];
  onCreate: (name: string) => Promise<void>;
  onRename: (id: string, name: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  /** File products under a category, or null to take them out. */
  onAssign: (productIds: string[], categoryId: string | null) => Promise<void>;
  onAddProduct: (categoryId: string | null) => void;
  onEditProduct: (productId: string) => void;
  onDeleteProduct: (productId: string) => void;
}

const input = "w-full bg-white border border-black/10 rounded-xl px-3 py-2.5 text-xs font-semibold focus:outline-none focus:border-[var(--brand-primary)]";
const solidBtn = "inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--brand-primary)] px-4 py-2.5 text-[11px] font-black uppercase tracking-wider text-[var(--brand-on-primary)] hover:bg-[var(--brand-primary-dark)] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed";
const plainBtn = "inline-flex items-center justify-center gap-1.5 rounded-xl border-2 border-black/10 bg-white px-4 py-2 text-[11px] font-black uppercase tracking-wider text-black hover:border-[var(--brand-primary)] transition-colors cursor-pointer";
const card = "bg-white border border-black/10 rounded-2xl shadow-sm overflow-hidden";
const price = (n?: number) => (n ? `₹${n.toLocaleString("en-IN")}` : "No price");

export default function InventoryPanel(props: Props) {
  const { ready, categories, products, onCreate, onRename, onDelete, onAssign, onAddProduct, onEditProduct, onDeleteProduct } = props;
  const [view, setView] = useState<"products" | "categories">("products");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [pickQuery, setPickQuery] = useState("");
  const [busy, setBusy] = useState(false);

  const selected = categories.find((c) => c.id === selectedId) ?? categories[0] ?? null;
  const nameOf = (id?: string | null) => categories.find((c) => c.id === id)?.name ?? "No category";
  const matches = (p: InventoryProduct, q: string) => p.name.toLowerCase().includes(q.trim().toLowerCase());
  const listed = products.filter(
    (p) => matches(p, query) && (filter === "ALL" || (filter === "NONE" ? !categories.some((c) => c.id === p.categoryId) : p.categoryId === filter)),
  );
  const inside = selected ? products.filter((p) => p.categoryId === selected.id) : [];
  const outside = selected ? products.filter((p) => p.categoryId !== selected.id && matches(p, pickQuery)) : [];

  const run = async (task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await task();
    } catch (err) {
      console.error(err);
      alert("That could not be saved. Check that the category name is not already used, then try again.");
    } finally {
      setBusy(false);
    }
  };

  const closePicker = () => {
    setPicking(false);
    setPicked([]);
    setPickQuery("");
  };

  const productRow = (p: InventoryProduct, showCategory: boolean, actions: React.ReactNode) => (
    <li key={p.id} className="flex items-center gap-3 px-4 py-3">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold break-words">{p.name}</p>
        <p className="text-[11px] font-semibold text-black/50 break-words">
          {price(p.price)}
          {showCategory && ` · ${nameOf(p.categoryId)}`}
          {p.desc && ` · ${p.desc}`}
        </p>
      </div>
      <button type="button" onClick={() => onEditProduct(p.id)} className="p-1.5 rounded-lg hover:bg-black/5 cursor-pointer" aria-label={`Edit ${p.name}`} title="Edit product">
        <Edit2 className="w-4 h-4" />
      </button>
      {actions}
    </li>
  );

  return (
    <div className="max-w-[1200px] mx-auto w-full pb-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[28px] font-black tracking-tight leading-tight">Inventory</h2>
          <p className="text-xs font-semibold text-black/60">Products and categories in one place.</p>
        </div>
        <div className="flex gap-1 rounded-2xl border border-black/10 bg-white p-1.5">
          {(["products", "categories"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`rounded-xl px-4 py-2 text-[11px] font-black uppercase tracking-wider cursor-pointer ${view === v ? "bg-[var(--brand-primary)] text-[var(--brand-on-primary)]" : "hover:bg-black/5"}`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {!ready && (
        <p className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-800">
          Categories are not switched on yet: the database update 0009_product_categories.sql still needs to be run.
        </p>
      )}

      {view === "products" ? (
        <div className={card}>
          <div className="flex flex-wrap gap-2 p-4 border-b border-black/10">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-black/40" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products..." className={`${input} pl-9`} />
            </div>
            <select value={filter} onChange={(e) => setFilter(e.target.value)} className={`${input} !w-auto cursor-pointer`} aria-label="Category">
              <option value="ALL">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
              <option value="NONE">No category</option>
            </select>
            <button type="button" onClick={() => onAddProduct(categories.some((c) => c.id === filter) ? filter : null)} className={solidBtn}>
              <Plus className="w-4 h-4" /> Add product
            </button>
          </div>
          <ul className="divide-y divide-black/5">
            {listed.map((p) =>
              productRow(
                p,
                true,
                <button type="button" onClick={() => onDeleteProduct(p.id)} className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer" aria-label={`Delete ${p.name}`} title="Delete product">
                  <Trash2 className="w-4 h-4" />
                </button>,
              ),
            )}
            {listed.length === 0 && <li className="px-4 py-10 text-center text-xs font-semibold text-black/50">No products found.</li>}
          </ul>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <div className={`${card} self-start`}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const name = newName.trim();
                if (!name) return;
                run(async () => {
                  await onCreate(name);
                  setNewName("");
                });
              }}
              className="flex gap-2 p-4 border-b border-black/10"
            >
              <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New category" className={input} />
              <button type="submit" disabled={!ready || busy || !newName.trim()} className={solidBtn}>
                <Plus className="w-4 h-4" /> Add
              </button>
            </form>
            <ul className="divide-y divide-black/5">
              {categories.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(c.id);
                      setRenaming(null);
                      closePicker();
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left cursor-pointer ${selected?.id === c.id ? "bg-[var(--brand-primary)]/10" : "hover:bg-black/[0.03]"}`}
                  >
                    <span className="flex items-center gap-2 min-w-0 text-sm font-bold">
                      <Tag className="w-4 h-4 shrink-0 text-[var(--brand-primary)]" />
                      <span className="break-words">{c.name}</span>
                    </span>
                    <span className="rounded-full bg-black/5 px-2 py-0.5 text-[10px] font-black">{products.filter((p) => p.categoryId === c.id).length}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className={`${card} self-start`}>
            {!selected ? (
              <div className="p-12 text-center">
                <Tag className="w-8 h-8 mx-auto text-[var(--brand-primary)]" />
                <p className="mt-3 text-base font-bold">Create your first category</p>
                <p className="mt-1 text-xs font-semibold text-black/55">Then choose which products belong in it.</p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-black/10">
                  {renaming !== null ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const name = renaming.trim();
                        if (!name) return;
                        run(async () => {
                          await onRename(selected.id, name);
                          setRenaming(null);
                        });
                      }}
                      className="flex gap-2 flex-1 min-w-[220px]"
                    >
                      <input autoFocus value={renaming} onChange={(e) => setRenaming(e.target.value)} className={input} />
                      <button type="submit" className={solidBtn} aria-label="Save name"><Check className="w-4 h-4" /></button>
                      <button type="button" onClick={() => setRenaming(null)} className={plainBtn} aria-label="Cancel"><X className="w-4 h-4" /></button>
                    </form>
                  ) : (
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h3 className="text-lg font-black break-words">{selected.name}</h3>
                      <button type="button" onClick={() => setRenaming(selected.name)} className="p-1.5 rounded-lg hover:bg-black/5 cursor-pointer" aria-label="Rename category" title="Rename category">
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Delete category "${selected.name}"? Its products are kept, without a category.`)) run(() => onDelete(selected.id));
                        }}
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                        aria-label="Delete category"
                        title="Delete category"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => (picking ? closePicker() : setPicking(true))} className={plainBtn}>
                      {picking ? <X className="w-4 h-4" /> : <Check className="w-4 h-4" />} {picking ? "Close" : "Choose products"}
                    </button>
                    <button type="button" onClick={() => onAddProduct(selected.id)} className={solidBtn}>
                      <Plus className="w-4 h-4" /> Add product
                    </button>
                  </div>
                </div>

                {picking && (
                  <div className="border-b border-black/10 bg-black/[0.02] p-4 space-y-3">
                    <input value={pickQuery} onChange={(e) => setPickQuery(e.target.value)} placeholder="Search inventory products..." className={input} />
                    <ul className="max-h-64 overflow-y-auto rounded-xl border border-black/10 bg-white divide-y divide-black/5">
                      {outside.map((p) => (
                        <li key={p.id}>
                          <label className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-black/[0.03]">
                            <input
                              type="checkbox"
                              className="w-4 h-4 accent-[var(--brand-primary)]"
                              checked={picked.includes(p.id)}
                              onChange={() => setPicked((prev) => (prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]))}
                            />
                            <span className="flex-1 min-w-0 text-xs font-bold break-words">{p.name}</span>
                            <span className="shrink-0 text-[10px] font-semibold text-black/45">{nameOf(p.categoryId)}</span>
                          </label>
                        </li>
                      ))}
                      {outside.length === 0 && <li className="px-3 py-4 text-center text-xs font-semibold text-black/50">No other products found.</li>}
                    </ul>
                    <button
                      type="button"
                      disabled={busy || picked.length === 0}
                      onClick={() => run(async () => { await onAssign(picked, selected.id); closePicker(); })}
                      className={`${solidBtn} w-full`}
                    >
                      {busy ? "Saving..." : `Add ${picked.length || ""} to ${selected.name}`}
                    </button>
                  </div>
                )}

                <ul className="divide-y divide-black/5">
                  {inside.map((p) =>
                    productRow(
                      p,
                      false,
                      <button type="button" disabled={busy} onClick={() => run(() => onAssign([p.id], null))} className="p-1.5 rounded-lg text-black/45 hover:text-red-600 hover:bg-red-50 cursor-pointer" aria-label={`Remove ${p.name} from ${selected.name}`} title="Remove from this category">
                        <X className="w-4 h-4" />
                      </button>,
                    ),
                  )}
                  {inside.length === 0 && <li className="px-4 py-10 text-center text-xs font-semibold text-black/50">No products in this category yet.</li>}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
