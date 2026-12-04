"use server";

import { findAnyByPasscode } from "@/lib/accounts";
import { startSession, homeFor } from "@/lib/session";

export type LoginResult = { ok: true; redirect: string } | { ok: false; error: string };

const fail = async (error: string): Promise<LoginResult> => {
  // Slow down passcode guessing a little.
  await new Promise((r) => setTimeout(r, 600));
  return { ok: false, error };
};

/**
 * One passcode box for everyone. The passcode alone decides where you land:
 * staff → their terminal, Matthew Sports admin → its admin panel,
 * owner → the admin panel with every branch.
 */
export async function loginAction(input: { passcode: string }): Promise<LoginResult> {
  const passcode = input.passcode.trim();
  if (!passcode) return { ok: false, error: "Enter your passcode." };
  const account = await findAnyByPasscode(passcode);
  if (!account) return fail("Incorrect passcode.");
  await startSession(account);
  return { ok: true, redirect: homeFor(account) };
}
