"use client";

import React from "react";
import { ClerkProvider } from "@clerk/nextjs";
import { clerkAppearance, clerkTexts } from "@/lib/clerk-appearance";

const CLERK_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

export function AppClerkProvider({ children }: { children: React.ReactNode }) {
  if (!CLERK_PUBLISHABLE_KEY) {
    return <>{children}</>;
  }

  return (
    <ClerkProvider
      publishableKey={CLERK_PUBLISHABLE_KEY}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      afterSignOutUrl="/login"
      telemetry={false}
      appearance={clerkAppearance}
      localization={clerkTexts}
    >
      {children}
    </ClerkProvider>
  );
}
