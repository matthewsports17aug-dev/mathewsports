import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getOrder } from "@/lib/db";
import { getAdvanceOrder } from "@/lib/advance";
import { BRANCH } from "@/lib/branches/pos1";
import { resolveTheme, themeCss } from "@/lib/branches/types";
import { getThemeId } from "@/lib/settings";
import { getShopProfile } from "@/lib/shop";
import { parseFormat } from "@/app/_receipts/advance-receipt";
import InvoiceSheet from "@/app/_receipts/invoice-sheet";
import InvoiceThermal from "@/app/_receipts/invoice-thermal";

// Matthew Sports (POS 1) invoice. ?format=a4|a5|thermal58|thermal80
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return { title: `Invoice - ${id} · ${(await getShopProfile("pos1")).shopName}` };
}

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ format?: string }>;
}) {
  const [{ id }, { format }] = await Promise.all([params, searchParams]);
  const fmt = parseFormat(format);
  const [order, savedThemeId, shop] = await Promise.all([getOrder(id), getThemeId("pos1"), getShopProfile("pos1")]);
  if (!order) notFound();

  // A bill that completed an advance order shows each payment (advance + balance) with its mode.
  const advance = order.advance_order_id ? await getAdvanceOrder("pos1", order.advance_order_id).catch(() => null) : null;
  const theme = <style>{themeCss(resolveTheme(BRANCH, savedThemeId))}</style>;

  if (fmt === "thermal58" || fmt === "thermal80") {
    return (
      <>
        {theme}
        <InvoiceThermal order={order} shop={shop} format={fmt} advance={advance} />
      </>
    );
  }
  return (
    <>
      {theme}
      <InvoiceSheet order={order} shop={shop} format={fmt} advance={advance} />
    </>
  );
}
