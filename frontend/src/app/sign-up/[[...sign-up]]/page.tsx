import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth/AuthFrame";
import { ClerkSignUp } from "./clerk-sign-up";

export default function SignUpPage() {
  const isClerkConfigured = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

  if (!isClerkConfigured) {
    redirect("/login");
  }

  return (
    <AuthFrame>
      <ClerkSignUp />
    </AuthFrame>
  );
}
