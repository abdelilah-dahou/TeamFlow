"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { usePasswordSignIn, useSignUp, type SignUp } from "@/lib/registration";
import { AccountForm } from "@/components/auth/AccountForm";
import { AuthFrame, AuthHeading } from "@/components/auth/AuthFrame";
import { ClerkEntry, NoWayIn } from "@/components/auth/ClerkEntry";
import { LinkProblem, SignUpClosed } from "@/components/auth/SignUpNotice";

const HAS_CLERK = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

type Mode = "login" | "register";

function loginText(passwords: boolean): string {
  if (!passwords) return "Sign in to your workspace";
  return HAS_CLERK ? "Enter your email or use Clerk to continue" : "Enter your email and password to continue";
}

function headings(mode: Mode, signUp: SignUp, passwords: boolean): { title: string; text: string } {
  if (mode === "login") return { title: "Welcome back", text: loginText(passwords) };
  if (signUp.state === "invited") {
    const text = passwords
      ? "You are invited. Choose a password to make your account"
      : `You are invited. Make your account with ${signUp.invitation.email}, then accept the invitation in TeamFlow`;
    return { title: `Join ${signUp.invitation.workspace}`, text };
  }
  if (signUp.state === "open") {
    return { title: "Create an account", text: passwords ? "Enter your workspace details to get started" : "You get a workspace of your own" };
  }
  return { title: "Create an account", text: signUp.state === "loading" ? "One moment…" : "Accounts are made by invitation" };
}

/** Clerk, the form for email and password, or both: whatever the server accepts for what the person wants. */
function Entry({ mode, signUp, passwords }: { mode: Mode; signUp: SignUp; passwords: boolean }) {
  const isNew = mode === "register";
  if (isNew && signUp.state === "loading") return null;
  const problem = isNew && "problem" in signUp && signUp.problem;
  // With passwords, an invitation link leads straight to choosing one.
  const byClerk = HAS_CLERK && !(isNew && passwords && signUp.state === "invited");
  return (
    <>
      {problem && <LinkProblem>{problem}</LinkProblem>}
      {isNew && signUp.state === "closed" ? (
        <SignUpClosed />
      ) : (
        <>
          {byClerk && <ClerkEntry mode={mode} alone={!passwords} />}
          {passwords && <AccountForm mode={mode} signUp={signUp} />}
          {!passwords && !HAS_CLERK && <NoWayIn />}
        </>
      )}
    </>
  );
}

export default function LoginPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const { code, signUp } = useSignUp();
  const [chosen, setMode] = useState<Mode | null>(null);
  // Whoever opens an invitation link came to make an account.
  const mode = chosen ?? (code ? "register" : "login");
  const passwords = usePasswordSignIn();
  const { title, text } = headings(mode, signUp, passwords);

  useEffect(() => {
    if (!loading && user) router.replace("/dashboard");
  }, [user, loading, router]);

  return (
    <AuthFrame>
      <AuthHeading title={title} text={text} />
      <div className="space-y-5">
        <Entry mode={mode} signUp={signUp} passwords={passwords} />
      </div>
      <p className="mt-6 text-sm text-ink-muted">
        {mode === "login" ? "Don't have an account?" : "Already have an account?"}{" "}
        <button
          type="button"
          onClick={() => setMode(mode === "login" ? "register" : "login")}
          className="cursor-pointer rounded-sm font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:decoration-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus pointer-coarse:min-h-11 pointer-coarse:px-1"
        >
          {mode === "login" ? "Sign up" : "Sign in"}
        </button>
      </p>
      <p className="mt-8 border-t border-line pt-4 text-caption text-ink-muted">
        By clicking continue, you agree to our terms of service and privacy policy.
      </p>
    </AuthFrame>
  );
}
