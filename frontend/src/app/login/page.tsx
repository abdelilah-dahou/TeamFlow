"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { ApiError, isTooMany, register, waitingTime } from "@/lib/api";
import { toast } from "sonner";
import { Sparkles, ShieldCheck } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Wordmark } from "@/components/Wordmark";
import { buttonVariants } from "@/components/ui/button";
import { fieldClasses } from "@/components/ui/input";

const CLERK_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const router = useRouter();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const baseId = useId();

  useEffect(() => {
    if (!loading && user) router.replace("/dashboard");
  }, [user, loading, router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === "register") {
        await register({
          email,
          name,
          password,
          organization_name: organizationName || undefined,
        });
        toast.success("Account created");
      }
      await login(email, password);
      toast.success(`Welcome back, ${email}!`);
      router.replace("/dashboard");
    } catch (err) {
      if (isTooMany(err)) {
        toast.error(`Too many sign-in attempts. Try again ${waitingTime(err.retryAfter)}.`);
      } else if (err instanceof ApiError) {
        const data = err.data as Record<string, unknown> | null;
        const detail =
          (data && (data.detail as string)) ||
          (data && Object.values(data).flat().join(" ")) ||
          "Invalid credentials. Please try again.";
        toast.error(String(detail));
      } else {
        toast.error("Network error — please verify server status.");
      }
    } finally {
      setSubmitting(false);
    }
  }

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
              {mode === "login" ? "Welcome back" : "Create an account"}
            </h1>
            <p className="text-xs text-ink-muted">
              {mode === "login"
                ? (CLERK_PUBLISHABLE_KEY ? "Enter your email or use Clerk to continue" : "Enter your email and password to continue")
                : "Enter your workspace details to get started"}
            </p>
          </div>

          {/* Clerk SSO Button */}
          {Boolean(CLERK_PUBLISHABLE_KEY) && (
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

          {/* Form */}
          <form onSubmit={onSubmit} className="space-y-3.5">
            {mode === "register" && (
              <>
                <div className="space-y-1">
                  <label htmlFor={`${baseId}-name`} className="mb-1.5 block text-xs font-semibold text-ink">
                    Full name
                  </label>
                  <input
                    id={`${baseId}-name`}
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Morgan"
                    className={fieldClasses}
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor={`${baseId}-organization`} className="mb-1.5 block text-xs font-semibold text-ink">
                    Company / organization
                  </label>
                  <input
                    id={`${baseId}-organization`}
                    type="text"
                    required
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                    placeholder="Acme Corp"
                    className={fieldClasses}
                  />
                </div>
              </>
            )}

            <div className="space-y-1">
              <label htmlFor={`${baseId}-email`} className="mb-1.5 block text-xs font-semibold text-ink">
                Email
              </label>
              <input
                id={`${baseId}-email`}
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.example"
                className={fieldClasses}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={`${baseId}-password`} className="mb-1.5 block text-xs font-semibold text-ink">
                Password
              </label>
              <input
                id={`${baseId}-password`}
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className={fieldClasses}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className={buttonVariants({ className: "w-full" })}
            >
              {submitting
                ? "Processing..."
                : mode === "login"
                ? "Sign in to workspace"
                : "Create account"}
            </button>
          </form>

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
