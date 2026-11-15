export const WIDGET_DATA_STATUSES = Object.freeze([
  "loading",
  "ready",
  "empty",
  "unavailable",
  "error",
]);

const quotes = Object.freeze([
  "Small steps still move a life forward.",
  "Make room for what matters.",
  "Consistency can be quiet and still be powerful.",
  "Begin again with intention.",
  "Notice what is already working.",
]);

export const getDailyQuote = (dateKey) => {
  if (typeof dateKey !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    throw new TypeError("Daily quote requires a YYYY-MM-DD date key");
  }
  const dayNumber = Number(dateKey.replaceAll("-", ""));
  return { text: quotes[dayNumber % quotes.length] };
};

export const getRuntimeOverviewData = (dateKey) => ({
  "daily-habits": {
    status: "unavailable",
    message: "Journal habits are not connected to a live data source yet.",
  },
  "finance-balance": {
    status: "unavailable",
    message: "No live Finance balance is available yet.",
  },
  "daily-goals": {
    status: "unavailable",
    message: "No live goal measurements are available yet.",
  },
  "latest-transactions": {
    status: "unavailable",
    message: "No live Finance transactions are available yet.",
  },
  "weekly-calendar": {
    status: "unavailable",
    message: "No live Productivity schedule is available yet.",
  },
  activity: {
    status: "unavailable",
    message: "No live activity series is available yet.",
  },
  "daily-quote": {
    status: "ready",
    ...getDailyQuote(dateKey),
  },
});

export const getGoalProgress = (value, target) => {
  if (
    !Number.isFinite(value) ||
    !Number.isFinite(target) ||
    target <= 0
  ) {
    return null;
  }
  return Math.min(100, Math.max(0, (value / target) * 100));
};
