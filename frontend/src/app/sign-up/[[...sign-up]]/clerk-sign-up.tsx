"use client";

import Link from "next/link";
import { SignUp } from "@clerk/nextjs";
import { SignUpClosed } from "@/components/auth/SignUpNotice";
import { useRegistrationMode } from "@/lib/registration";

/** Clerk makes accounts of its own; the form shows only where TeamFlow would accept one. */
export function ClerkSignUp() {
  const mode = useRegistrationMode();
  if (!mode) return null;
  if (mode === "invited") {
    return (
      <div className="w-full max-w-[360px] space-y-4">
        <SignUpClosed />
        <Link href="/login" className="block text-center text-xs font-bold text-ink underline underline-offset-2">
          Sign in
        </Link>
      </div>
    );
  }
  return (
    <SignUp
      fallbackRedirectUrl="/dashboard"
      signInUrl="/sign-in"
      appearance={{
        elements: {
          rootBox: "mx-auto",
          card: "bg-surface border border-line shadow-float text-ink",
        },
      }}
    />
  );
}
