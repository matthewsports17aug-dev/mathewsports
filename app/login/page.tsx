import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession, homeFor } from "@/lib/session";
import { getThemeId } from "@/lib/settings";
import { getShopProfile } from "@/lib/shop";
import { BRANCH as POS1 } from "@/lib/branches/pos1";
import { resolveTheme } from "@/lib/branches/types";
import LoginForm from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  const shop = await getShopProfile("pos1");
  return { title: `Sign in · ${shop.shopName}` };
}

// The sign-in screen shows Matthew Sports only. The passcode decides where you go.
export default async function LoginPage() {
  const session = await getSession();
  if (session) redirect(homeFor(session));
  const [theme, shop] = await Promise.all([getThemeId("pos1"), getShopProfile("pos1")]);
  return (
    <LoginForm
      branch={{
        id: "pos1",
        shopName: shop.shopName,
        tagline: shop.tagline,
        address: shop.address,
        logo: shop.logoMark,
        logoBg: shop.logoBackground,
        colors: resolveTheme(POS1, theme).colors,
      }}
    />
  );
}
