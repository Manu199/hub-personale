// Da unire a theme.extend in tailwind.config.js (Tailwind v3).
// Con Tailwind v4 usa invece il blocco @theme del README.
module.exports = {
  darkMode: ["selector", '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        qg: {
          bg: "var(--qg-bg)",
          surface: "var(--qg-surface)",
          "surface-2": "var(--qg-surface-2)",
          border: "var(--qg-border)",
          text: "var(--qg-text)",
          muted: "var(--qg-text-muted)",
          primary: "var(--qg-primary)",
          "primary-hover": "var(--qg-primary-hover)",
          "on-primary": "var(--qg-on-primary)",
          "primary-soft": "var(--qg-primary-soft)",
          success: "var(--qg-success)",
          danger: "var(--qg-danger)",
          warning: "var(--qg-warning)",
          "layer-top": "var(--qg-layer-top)",
          "layer-mid": "var(--qg-layer-mid)",
          "layer-bot": "var(--qg-layer-bot)",
        },
      },
      borderRadius: { qg: "var(--qg-radius)" },
      fontFamily: {
        sans: ["Geist Variable", "system-ui", "sans-serif"],
        mono: ["Geist Mono Variable", "ui-monospace", "monospace"],
      },
    },
  },
};
