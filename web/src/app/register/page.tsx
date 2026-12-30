import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/features/auth/components/auth-shell";
import { RegisterForm } from "@/features/auth/components/register-form";

export const metadata: Metadata = {
  title: "Criar conta — IWrite",
};

export default function RegisterPage() {
  return (
    <AuthShell
      title="Crie sua conta"
      description="Seu espaço pessoal é criado automaticamente, pronto para o primeiro livro."
      footer={
        <>
          Já tem uma conta?{" "}
          <Link href="/login" className="font-semibold text-accent-primary underline underline-offset-2 hover:text-accent-hover">
            Entrar
          </Link>
        </>
      }
    >
      <RegisterForm />
    </AuthShell>
  );
}
