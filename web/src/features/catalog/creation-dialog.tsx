"use client";

import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/button";

export function CreationDialog({ titleId, onCancel, onVisibility, confirmExit, storageFailed, onContinue, onExit, children }: { titleId: string; onCancel: () => void; onVisibility: (ready: boolean) => void; confirmExit: boolean; storageFailed: boolean; onContinue: () => void; onExit: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = ref.current;
    if (!dialog) return;
    let focused: HTMLElement | null = dialog.querySelector("input");
    let position = 0;
    // The top layer escapes ancestor opacity/inertness. Suspend it while its catalog
    // is hidden or the existing session guard is verifying access, keeping the form mounted.
    const ancestors: HTMLElement[] = [];
    for (let parent = dialog.parentElement; parent; parent = parent.parentElement) ancestors.push(parent);
    function syncVisibility() {
      if (!dialog) return;
      const suspended = ancestors.some(element => element.hidden || element.hasAttribute("inert"));
      if (suspended && dialog.open) {
        if (dialog.contains(document.activeElement)) focused = document.activeElement as HTMLElement;
        position = dialog.scrollTop;
        dialog.close();
        onVisibility(false);
      } else if (!suspended && !dialog.open) {
        dialog.showModal();
        onVisibility(true);
        focused?.focus({ preventScroll: true });
        dialog.scrollTop = position;
      }
    }
    const observer = new MutationObserver(syncVisibility);
    ancestors.forEach(element => observer.observe(element, { attributes: true, attributeFilter: ["hidden", "inert"] }));
    syncVisibility();
    return () => { observer.disconnect(); dialog.close(); if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, [ref, onVisibility]);
  return <dialog ref={ref} aria-labelledby={titleId} aria-modal="true" onKeyDown={event => { if (event.key === "Escape" && confirmExit) { event.preventDefault(); event.stopPropagation(); onContinue(); } else keepFocusInside(event); }} onCancel={event => { event.preventDefault(); if (confirmExit) onContinue(); else onCancel(); }} className="fixed inset-4 m-auto h-[650px] [@media(min-width:900px)_and_(min-height:700px)]:h-[570px] max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-5xl overflow-hidden overscroll-contain rounded-editorial-panel border border-line-subtle bg-surface-panel p-0 text-ink-primary shadow-editorial-raised backdrop:bg-[color-mix(in_srgb,var(--text-primary)_40%,transparent)]">
    <div className="h-full" inert={confirmExit}>{children}</div>
    {confirmExit && <ExitConfirmation storageFailed={storageFailed} onContinue={onContinue} onExit={onExit} />}
  </dialog>;
}

function ExitConfirmation({ storageFailed, onContinue, onExit }: { storageFailed: boolean; onContinue: () => void; onExit: () => void }) {
  const container = useRef<HTMLDivElement>(null);
  const title = useId();
  const description = useId();
  useEffect(() => {
    container.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, []);
  return <div className="absolute inset-0 z-10 flex items-center justify-center bg-[color-mix(in_srgb,var(--text-primary)_40%,transparent)] p-4">
    <div ref={container} role="alertdialog" aria-modal="true" aria-labelledby={title} aria-describedby={description} className="max-h-full w-full max-w-md overflow-y-auto rounded-editorial-panel border border-line-subtle bg-surface-panel p-6 shadow-editorial-raised">
      <h2 id={title} className="font-editorial text-xl font-semibold">Sair da criação?</h2>
      <p id={description} className="mt-3 text-sm text-ink-muted">{storageFailed ? "Não foi possível guardar o rascunho neste dispositivo. Ao sair, a recuperação após recarregar a página não está garantida." : "Seu rascunho está guardado neste dispositivo e poderá ser recuperado ao voltar."}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-3"><Button type="button" variant="ghost" onClick={onContinue}>Continuar editando</Button><Button type="button" onClick={onExit}>Sair da criação</Button></div>
    </div>
  </div>;
}

function keepFocusInside(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== "Tab") return;
  const controls = [...event.currentTarget.querySelectorAll<HTMLElement>(
    'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
  )].filter(element => element.tabIndex >= 0 && element.getClientRects().length > 0 && !element.closest("[hidden], [inert]"));
  if (!controls.length) return;
  const first = controls[0];
  const last = controls[controls.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && (active === first || !event.currentTarget.contains(active))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !event.currentTarget.contains(active))) {
    event.preventDefault();
    first.focus();
  }
}

