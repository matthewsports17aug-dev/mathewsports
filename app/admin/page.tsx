import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession, isOwner } from "@/lib/session";
import { getShopProfile } from "@/lib/shop";
import AdminPanel from "./admin-panel";

export async function generateMetadata(): Promise<Metadata> {
  const session = await getSession();
  if (isOwner(session)) {
    const [a, b] = await Promise.all([getShopProfile("pos1"), getShopProfile("pos2")]);
    return { title: `Admin Panel · ${a.shopName} & ${b.shopName}` };
  }
  return { title: `Admin Panel · ${(await getShopProfile(session?.branch === "pos2" ? "pos2" : "pos1")).shopName}` };
}

export default async function AdminPage() {
  const session = await getSession();
  if (session?.role !== "admin") redirect("/login");
  return <AdminPanel adminName={session.display_name || session.id} owner={isOwner(session)} />;
}
