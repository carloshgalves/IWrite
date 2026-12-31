import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/features/auth/components/auth-shell";
import { LoginForm } from "@/features/auth/components/login-form";

export const metadata: Metadata = {
  title: "Entrar — IWrite",
};

/**
 * Reads `?reason=expired` on the server and hands it down. Doing it with useSearchParams instead
 * would force this subtree to render on the client, and the form would be missing from the
 * server-rendered HTML - a visible flash of a login page with no login form.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;

  return (
    <AuthShell
      title="Bem-vindo de volta"
      description="Entre para continuar de onde parou."
      footer={
        <>
          Ainda não tem uma conta?{" "}
          <Link href="/register" className="font-semibold text-accent-primary underline underline-offset-2 hover:text-accent-hover">
            Criar conta
          </Link>
        </>
      }
    >
      <LoginForm expired={reason === "expired"} />
    </AuthShell>
  );
}
