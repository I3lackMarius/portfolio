export const themeTokens = Object.freeze({
  light: Object.freeze({
    "--life-canvas": "#eeeefe",
    "--life-surface": "#fcfbfc",
    "--life-paper": "#ffffff",
    "--life-ink": "#161b25",
    "--life-muted": "#666b78",
    "--life-line": "#e6e6ec",
    "--life-subtle": "#f5f5f8",
    "--life-accent": "#5a48f9",
    "--life-event": "#e0effc",
    "--life-event-ink": "#304760",
    "--life-goal-end": "#f3d7f4",
    "--life-shadow": "0 4px 12px #423b6b12",
    "--life-success": "#00ac4f",
    "--life-danger": "#d14f4f",
    "--life-nav-active": "#9cf8e9",
    "--life-color-scheme": "light",
  }),
  dark: Object.freeze({
    "--life-canvas": "#141420",
    "--life-surface": "#1b1c29",
    "--life-paper": "#242634",
    "--life-ink": "#eef0f8",
    "--life-muted": "#b0b4c6",
    "--life-line": "#3b3e50",
    "--life-subtle": "#303242",
    "--life-accent": "#5a48f9",
    "--life-event": "#283e59",
    "--life-event-ink": "#d9ebff",
    "--life-goal-end": "#382b47",
    "--life-shadow": "0 4px 12px #0003",
    "--life-success": "#65d9a4",
    "--life-danger": "#ff929f",
    "--life-nav-active": "#a6fff0",
    "--life-color-scheme": "dark",
  }),
});

export const moduleTokens = Object.freeze({
  overview: Object.freeze({ accent: "#5a48f9", soft: "#f0ebff" }),
  productivity: Object.freeze({ accent: "#f09932", soft: "#fff1df" }),
  health: Object.freeze({ accent: "#17b94e", soft: "#e5f6ed" }),
  finance: Object.freeze({ accent: "#17a6b9", soft: "#e4f7f9" }),
  journal: Object.freeze({ accent: "#7856d8", soft: "#f1edff" }),
});

export const getModuleTokens = (module) => {
  const tokens = moduleTokens[module];
  if (!tokens) {
    throw new RangeError(`Unknown Life2.0 module theme: ${module}`);
  }
  return tokens;
};
