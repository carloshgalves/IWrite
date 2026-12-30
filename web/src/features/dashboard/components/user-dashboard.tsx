"use client";

import { useState } from "react";
import Link from "next/link";
import { buttonClassName } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorState, LoadingState } from "@/components/ui/feedback";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeading } from "@/components/ui/page-heading";
import { DashboardMetricCard } from "@/features/dashboard/components/dashboard-metric-card";
import { WritingPeriodPicker } from "@/features/dashboard/components/writing-period-picker";
import type { WritingProgressPeriod } from "@/features/dashboard/api/dashboard-api";
import { useCurrentUserDashboard } from "@/features/dashboard/api/dashboard-hooks";

export function UserDashboard() {
  const [progressPeriod, setProgressPeriod] = useState<WritingProgressPeriod>("7d");
  const dashboardQuery = useCurrentUserDashboard(progressPeriod);

  return (
    <main className="min-h-0 flex-1 overflow-y-auto bg-surface-canvas px-5 py-6 text-ink-primary md:px-8 md:py-8">
      <div className="mx-auto grid w-full max-w-6xl gap-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <PageHeading icon="note" title="Minha escrita" description="Tudo o que você escreveu, somando todos os seus livros deste espaço de trabalho." />
          <Link href="/library" className={buttonClassName({ variant: "secondary", size: "sm" })}>
            Voltar para biblioteca
          </Link>
        </header>

        <WritingPeriodPicker label="Período do dashboard" value={progressPeriod} onChange={setProgressPeriod} />

        {dashboardQuery.isLoading ? <LoadingState label="Carregando dashboard..." /> : null}
        {dashboardQuery.isError ? <ErrorState message="Não foi possível carregar seu dashboard." /> : null}

        {dashboardQuery.data ? (
          <section className="grid gap-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              <DashboardMetricCard label="Palavras produtivas" value={formatSignedNumber(dashboardQuery.data.summary.productiveWords)} />
              <DashboardMetricCard label="Ajustes do manuscrito" value={formatSignedNumber(dashboardQuery.data.summary.manuscriptAdjustments)} />
              <DashboardMetricCard label="Dias com escrita" value={formatNumber(dashboardQuery.data.summary.writingDays)} />
              <DashboardMetricCard label="Livros escritos" value={formatNumber(dashboardQuery.data.summary.booksWrittenIn)} />
              <DashboardMetricCard label="Sequência atual" value={`${formatDays(dashboardQuery.data.summary.currentGlobalWritingStreak)}`} />
              <DashboardMetricCard label="Melhor sequência" value={`${formatDays(dashboardQuery.data.summary.bestGlobalWritingStreak)}`} />
            </div>

            <Card className="p-4">
              <h2 className="font-editorial text-lg font-semibold text-ink-primary">Série diária</h2>
              <p className="mt-1 text-sm text-ink-muted">Dias com escrita no período selecionado.</p>
              <ol data-testid="user-dashboard-daily-series" className="mt-4 grid gap-2">
                {dashboardQuery.data.dailySeries
                  .filter((day) => day.productiveWords !== 0 || day.manuscriptAdjustments !== 0)
                  .map((day) => (
                    <li key={day.date} className="flex flex-wrap items-center justify-between gap-2 rounded-editorial-control border border-line-subtle bg-surface-canvas p-3 text-sm">
                      <span className="text-ink-muted">{formatDate(day.date)}</span>
                      <span className="font-medium text-ink-primary">
                        {formatSignedNumber(day.productiveWords)} produtivas
                        {day.manuscriptAdjustments !== 0 ? ` · ${formatSignedNumber(day.manuscriptAdjustments)} ajustes` : ""}
                      </span>
                    </li>
                  ))}
              </ol>
            </Card>

            <Card className="p-4">
              <h2 className="font-editorial text-lg font-semibold text-ink-primary">Livros com contribuição</h2>
              <p className="mt-1 text-sm text-ink-muted">
                Contribuições registradas entre {formatDate(dashboardQuery.data.period.startDate)} e {formatDate(dashboardQuery.data.period.endDate)}.
              </p>
              {dashboardQuery.data.bookContributions.length === 0 ? (
                <EmptyState title="Nenhuma escrita produtiva registrada neste período." size="sm" />
              ) : (
                <ol className="mt-4 grid gap-2">
                  {dashboardQuery.data.bookContributions.map((book) => (
                    <li key={book.bookId} data-testid="user-dashboard-book-contribution" className="rounded-editorial-control border border-line-subtle bg-surface-canvas p-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <Link href={`/books/${book.bookId}`} className="font-editorial font-semibold text-accent-primary underline-offset-2 hover:underline">
                          {book.title}
                        </Link>
                        <span className="text-sm text-ink-muted">
                          {formatSignedNumber(book.productiveWords)} produtivas · {formatDays(book.writingDays)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </section>
        ) : null}
      </div>
    </main>
  );
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("pt-BR").format(value);
}

function formatDays(value: number) {
  return `${formatNumber(value)} ${value === 1 ? "dia" : "dias"}`;
}

function formatSignedNumber(value: number) {
  const formatted = formatNumber(Math.abs(value));
  if (value > 0) {
    return `+${formatted}`;
  }
  if (value < 0) {
    return `-${formatted}`;
  }
  return formatted;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${value}T00:00:00Z`));
}
