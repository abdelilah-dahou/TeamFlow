import { redirect } from "next/navigation";
import { ClerkSignUp } from "./clerk-sign-up";

export default function SignUpPage() {
  const isClerkConfigured = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

  if (!isClerkConfigured) {
    redirect("/login");
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg p-4 transition-colors">
      <ClerkSignUp />
    </div>
  );
}
