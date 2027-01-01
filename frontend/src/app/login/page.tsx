"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { useSignUp, type SignUp } from "@/lib/registration";
import { Sparkles, ShieldCheck } from "lucide-react";
import { AccountForm } from "@/components/auth/AccountForm";
import { LinkProblem, SignUpClosed } from "@/components/auth/SignUpNotice";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Wordmark } from "@/components/Wordmark";
import { buttonVariants } from "@/components/ui/button";

const CLERK_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

type Mode = "login" | "register";

function headings(mode: Mode, signUp: SignUp): { title: string; text: string } {
  if (mode === "login") {
    const text = CLERK_PUBLISHABLE_KEY ? "Enter your email or use Clerk to continue" : "Enter your email and password to continue";
    return { title: "Welcome back", text };
  }
  if (signUp.state === "invited") {
    return { title: `Join ${signUp.invitation.workspace}`, text: "You are invited. Choose a password to make your account" };
  }
  if (signUp.state === "open") return { title: "Create an account", text: "Enter your workspace details to get started" };
  return { title: "Create an account", text: signUp.state === "loading" ? "One moment…" : "Accounts are made by invitation" };
}

function Register({ signUp }: { signUp: SignUp }) {
  if (signUp.state === "loading") return null;
  return (
    <>
      {signUp.state !== "invited" && signUp.problem && <LinkProblem>{signUp.problem}</LinkProblem>}
      {signUp.state === "closed" ? <SignUpClosed /> : <AccountForm mode="register" signUp={signUp} />}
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
  const { title, text } = headings(mode, signUp);

  useEffect(() => {
    if (!loading && user) router.replace("/dashboard");
  }, [user, loading, router]);

  function loginWithClerk() {
    router.push(mode === "register" ? "/sign-up" : "/sign-in");
  }

  return (
    <div className="min-h-screen w-full lg:grid lg:grid-cols-2 bg-bg text-ink transition-colors">
      {/* Left hero pane */}
      <div className="relative hidden h-full flex-col justify-between bg-surface-raised p-10 lg:flex border-r border-line transition-colors">
        {/* Brand Header */}
        <div className="relative z-20 flex items-center gap-2.5 text-lg font-bold tracking-tight">
          <Wordmark />
        </div>

        {/* Testimonial Quote */}
        <div className="relative z-20 max-w-md space-y-4">
          <div className="flex items-center gap-4 pt-4 text-xs text-ink-muted">
            <div className="flex items-center gap-1.5">
              <span className="shrink-0 h-2 w-2 rounded-full bg-success-text animate-pulse"></span>
              <span>All systems operational</span>
            </div>
            {Boolean(CLERK_PUBLISHABLE_KEY) && (
              <>
                <span>•</span>
                <div className="flex items-center gap-1.5 text-ink-muted">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Clerk authentication active</span>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Footer Meta */}
        <div className="relative z-20 flex justify-between text-xs text-ink-muted font-mono">
          <span>Enterprise virtual tech management</span>
          <span>v2.0 standalone</span>
        </div>
      </div>

      {/* Right form pane */}
      <div className="relative flex min-h-screen flex-col items-center justify-center p-6 lg:p-12 bg-surface transition-colors">
        <div className="absolute top-6 right-6 z-20">
          <ThemeToggle />
        </div>
        <div className="w-full max-w-[360px] space-y-6">
          {/* Header */}
          <div className="flex flex-col space-y-1.5 text-center">
            <div className="mb-2 lg:hidden">
              <Wordmark />
            </div>
            <h1 className="text-2xl font-bold text-ink">
              {title}
            </h1>
            <p className="text-xs text-ink-muted">
              {text}
            </p>
          </div>

          {/* Clerk SSO Button */}
          {Boolean(CLERK_PUBLISHABLE_KEY) && (mode === "login" || signUp.state === "open") && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={loginWithClerk}
                className={buttonVariants({ variant: "secondary", className: "w-full" })}
              >
                <ShieldCheck className="h-4 w-4 text-ink-muted" />
                <span>{mode === "register" ? "Sign up with Clerk" : "Continue with Clerk"}</span>
              </button>

              <div className="relative flex items-center justify-center">
                <div className="w-full border-t border-line"></div>
                <span className="bg-surface px-2 text-caption font-bold text-ink-muted">
                  Or continue with email
                </span>
              </div>
            </div>
          )}

          {mode === "login" ? <AccountForm mode="login" signUp={signUp} /> : <Register signUp={signUp} />}

          {/* Toggle Login / Register */}
          <div className="text-center text-xs text-ink-muted">
            {mode === "login" ? "Don't have an account?" : "Already have an account?"}{" "}
            <button
              type="button"
              onClick={() => setMode(mode === "login" ? "register" : "login")}
              className="font-bold text-ink underline underline-offset-2 decoration-line-strong hover:decoration-ink cursor-pointer"
            >
              {mode === "login" ? "Sign up" : "Sign in"}
            </button>
          </div>

          {/* Terms Footer */}
          <p className="px-4 text-center text-caption text-ink-muted leading-relaxed">
            By clicking continue, you agree to our terms of service and privacy policy.
          </p>
        </div>
      </div>
    </div>
  );
}
