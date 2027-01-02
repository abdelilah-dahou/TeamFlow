"use client";

import Link from "next/link";
import { SignUp } from "@clerk/nextjs";
import { AuthHeading } from "@/components/auth/AuthFrame";
import { SignUpClosed } from "@/components/auth/SignUpNotice";
import { buttonVariants } from "@/components/ui/button";
import { useSignUp } from "@/lib/registration";

/** Clerk makes accounts of its own; the form shows only where TeamFlow would accept one. */
export function ClerkSignUp() {
  const { signUp } = useSignUp({ remembered: true });
  if (signUp.state === "loading") return null;
  if (signUp.state === "closed") {
    return (
      <>
        <AuthHeading title="Create an account" text="Accounts are made by invitation" />
        <SignUpClosed />
        <Link href="/login" className={buttonVariants({ variant: "secondary", className: "mt-5 self-start" })}>
          Sign in
        </Link>
      </>
    );
  }
  return (
    <SignUp
      fallbackRedirectUrl="/dashboard"
      signInUrl="/sign-in"
      initialValues={signUp.state === "invited" ? { emailAddress: signUp.invitation.email } : undefined}
    />
  );
}
