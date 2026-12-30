/** Every row of the dashboard that opens something looks and answers to the keyboard the same way. */
export const ROW_BUTTON =
  "rounded-editorial-control border border-line-subtle bg-surface-canvas transition duration-editorial-fast hover:border-line-selected hover:bg-surface-selected focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface-panel motion-reduce:transition-none";

export function formatSceneCount(value: number) {
  return `${new Intl.NumberFormat("pt-BR").format(value)} ${value === 1 ? "cena" : "cenas"}`;
}
