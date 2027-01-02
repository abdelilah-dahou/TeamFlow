import { SignIn } from "@clerk/nextjs";
import { redirect } from "next/navigation";
import { AuthFrame } from "@/components/auth/AuthFrame";

export default function SignInPage() {
  const isClerkConfigured = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

  if (!isClerkConfigured) {
    redirect("/login");
  }

  return (
    <AuthFrame>
      <SignIn fallbackRedirectUrl="/dashboard" signUpUrl="/sign-up" />
    </AuthFrame>
  );
}
