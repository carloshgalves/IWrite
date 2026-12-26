import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/features/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        surface: {
          canvas: "var(--surface-canvas)",
          panel: "var(--surface-panel)",
          subtle: "var(--surface-subtle)",
          heading: "var(--surface-heading)",
          selected: "var(--surface-selected)",
          disabled: "var(--surface-disabled)",
        },
        ink: {
          primary: "var(--text-primary)",
          muted: "var(--text-muted)",
          disabled: "var(--text-disabled)",
          inverse: "var(--text-inverse)",
        },
        line: {
          subtle: "var(--border-subtle)",
          strong: "var(--border-strong)",
          selected: "var(--border-selected)",
        },
        accent: {
          primary: "var(--accent-primary)",
          hover: "var(--accent-hover)",
          secondary: "var(--accent-secondary)",
          "on-primary": "var(--accent-on-primary)",
          subtle: "var(--accent-subtle)",
        },
        focus: "var(--focus-ring)",
        selection: "var(--selection)",
        status: {
          success: {
            surface: "var(--success-surface)",
            text: "var(--success-text)",
            border: "var(--success-border)",
          },
          warning: {
            surface: "var(--warning-surface)",
            text: "var(--warning-text)",
            border: "var(--warning-border)",
          },
          error: {
            surface: "var(--error-surface)",
            text: "var(--error-text)",
            border: "var(--error-border)",
          },
        },
      },
      fontFamily: {
        editorial: ["var(--font-editorial)"],
        ui: ["var(--font-ui)"],
      },
      spacing: {
        "editorial-1": "var(--space-1)",
        "editorial-2": "var(--space-2)",
        "editorial-3": "var(--space-3)",
        "editorial-4": "var(--space-4)",
        "editorial-6": "var(--space-6)",
        "editorial-8": "var(--space-8)",
      },
      minHeight: {
        control: "var(--control-height)",
        "control-compact": "var(--control-height-compact)",
      },
      borderRadius: {
        "editorial-control": "var(--radius-control)",
        "editorial-panel": "var(--radius-panel)",
        "editorial-pill": "var(--radius-pill)",
      },
      boxShadow: {
        "editorial-panel": "var(--shadow-panel)",
        "editorial-raised": "var(--shadow-raised)",
      },
      transitionDuration: {
        "editorial-fast": "var(--motion-fast)",
        "editorial-normal": "var(--motion-normal)",
      },
    },
  },
  plugins: [],
};

export default config;
