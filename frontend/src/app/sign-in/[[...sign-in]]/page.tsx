import { SignIn } from "@clerk/nextjs";
import { redirect } from "next/navigation";

export default function SignInPage() {
  const isClerkConfigured = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

  if (!isClerkConfigured) {
    redirect("/login");
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg p-4 transition-colors">
      <SignIn
        fallbackRedirectUrl="/dashboard"
        signUpUrl="/sign-up"
        appearance={{
          elements: {
            rootBox: "mx-auto",
            card: "bg-surface border border-line shadow-float text-ink",
          },
        }}
      />
    </div>
  );
}
