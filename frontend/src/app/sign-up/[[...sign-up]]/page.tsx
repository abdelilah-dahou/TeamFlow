import { SignUp } from "@clerk/nextjs";
import { redirect } from "next/navigation";

export default function SignUpPage() {
  const isClerkConfigured = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

  if (!isClerkConfigured) {
    redirect("/login");
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg p-4 transition-colors">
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
    </div>
  );
}
