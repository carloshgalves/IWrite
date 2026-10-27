---
name: frontend-a11y
description: Build and review keyboard, focus, semantic, forms and TipTap editor accessibility for the IWrite Next.js frontend.
---

# Frontend Accessibility for IWrite

Adapted from the original ECC `frontend-a11y`. Use **during implementation/review** of Next.js/React/TipTap components. `browser-qa` checks the experience later; this skill prevents and tests accessible regressions in code.

## Authoritative context

Read `AGENTS.md`, the Issue, current `web/src` components, relevant design/UX conventions, `docs/wiki/Quality-and-Review.md` and existing frontend tests. Never replace IWrite design semantics with generic upstream examples or assume a scanner grants WCAG conformance.

## Focus areas

1. **Semantics and forms:** native HTML controls; form labels linked to inputs; descriptive validation errors using `aria-invalid` and `aria-describedby`; explicit accessible names for icon-only buttons; use `type=button` where submitting is not intended.
2. **Keyboard and focus:** tab order, visible focus, Enter/Space activation, Escape/close behavior, focus trap/restoration for dialogs. Avoid arbitrary positive `tabIndex` and click-only cards.
3. **Narrative outline/kanban:** selected chapter/scene has correct semantics, drag/reorder interactions have keyboard-accessible alternatives, no focus loss when switching scenes or navigation state.
4. **TipTap/editor:** accessible editor name and editing instructions; formatting toolbar usable by keyboard without stealing caret or losing selection; announce save pending/failure/conflict non-disruptively via appropriate live region; do **not** silently change authoritative save or revision logic for an accessibility fix.
5. **Responsive and perceptual:** contrast and focus appearance, reduced-motion preferences, hit targets, screen-reader landmarks, long-scene scroll behavior across narrow viewports, error messages not conveyed by color alone.

## Verification seam

Use focused React Testing Library/Vitest assertions for semantics and keyboard behavior; Playwright for cross-component focus, long scenes and modal flows when justified. Add regression tests to the *observable user behavior* seam. Include screen-reader and keyboard-only human check when claiming support. Automated axe/linters assist, but coverage is partial and **not proof of WCAG 2.2 AA compliance**.

Report component/path, failure pattern, expected vs observed accessibility behavior, test command/result and any manual limitation. If never run, mark `NOT RUN`. Respect authorization, existing domain boundaries and synthetic manuscript data.

## CI billing contingency (mandatory)

Apply `docs/agents/ci-billing-fallback.md` and `AGENTS.md` when CI cannot allocate runners or required checks cannot execute. Keep `CI_NOT_RUN` separate from code failure, verify locally with real exit codes and isolated test-owned resources, and retain human merge/release gates.
