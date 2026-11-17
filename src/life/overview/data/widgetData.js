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
  "today-tasks": {
    status: "unavailable",
    message: "No live Productivity tasks are available yet.",
  },
  "projects-progress": {
    status: "unavailable",
    message: "No live Productivity projects are available yet.",
  },
  "health-today": { status: "unavailable", message: "Health data is not available." },
  "workout-progress": { status: "unavailable", message: "Workout data is not available." },
  "nutrition-summary": { status: "unavailable", message: "Nutrition data is not available." },
  "daily-quote": {
    status: "ready",
    ...getDailyQuote(dateKey),
  },
});

export const getHealthOverviewData = (summary) => {
  const optionalNumber = (value) => value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0);
  const fields = ["waterLiters", "sleepHours", "steps", "workoutMinutes"];
  if (!summary || typeof summary.date !== "string" || typeof summary.timezone !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(summary.date) || !isValidTimeZone(summary.timezone) ||
      !summary.shared?.wellbeing || !summary.shared.targets ||
      !fields.every((field) => optionalNumber(summary.shared.wellbeing[field]) && optionalNumber(summary.shared.targets[field])) ||
      !summary.workout || typeof summary.workout.from !== "string" ||
      !Array.isArray(summary.workout.recent) || !summary.workout.recent.every((item) =>
        typeof item.date === "string" && optionalNumber(item.durationMinutes)) ||
      !Number.isSafeInteger(summary.workout.completedSessions) || summary.workout.completedSessions < 0 ||
      !summary.nutrition || !Number.isSafeInteger(summary.nutrition.mealCount) || summary.nutrition.mealCount < 0 ||
      !summary.nutrition.targets || !["calories", "protein"].every((field) =>
        summary.nutrition[field] && optionalNumber(summary.nutrition[field].value) &&
        typeof summary.nutrition[field].complete === "boolean" && optionalNumber(summary.nutrition.targets[field]))) {
    throw new TypeError("Health Overview response is invalid");
  }
  return {
    "health-today": {
      status: "ready",
      wellbeing: Object.fromEntries(fields.map((field) => [field, summary.shared.wellbeing[field]])),
      targets: Object.fromEntries(fields.map((field) => [field, summary.shared.targets[field]])),
    },
    "workout-progress": {
      status: "ready", date: summary.date, from: summary.workout.from,
      completedSessions: summary.workout.completedSessions,
      recent: summary.workout.recent.map(({ date, durationMinutes }) => ({ date, durationMinutes })),
    },
    "nutrition-summary": {
      status: "ready", mealCount: summary.nutrition.mealCount,
      calories: { value: summary.nutrition.calories.value, complete: summary.nutrition.calories.complete },
      protein: { value: summary.nutrition.protein.value, complete: summary.nutrition.protein.complete },
      targets: { calories: summary.nutrition.targets.calories, protein: summary.nutrition.targets.protein },
    },
  };
};

export const getProductivityOverviewData = (summary) => {
  if (!summary || typeof summary.today !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(summary.today) ||
      typeof summary.timezone !== "string" ||
      !isValidTimeZone(summary.timezone) || !summary.tasks || !summary.projects ||
      !Array.isArray(summary.tasks.items) || !Array.isArray(summary.projects.items) ||
      !["total", "completed", "open"].every((key) => Number.isSafeInteger(summary.tasks[key]) && summary.tasks[key] >= 0) ||
      !summary.tasks.items.every((item) => typeof item.id === "string" && typeof item.title === "string" && typeof item.status === "string") ||
      typeof summary.projects.hasMore !== "boolean" ||
      !summary.projects.items.every((item) => typeof item.id === "string" && typeof item.name === "string" &&
        typeof item.status === "string" && (item.progressPercent === null || Number.isFinite(item.progressPercent)) &&
        Array.isArray(item.milestones) && item.milestones.every((milestone) =>
          typeof milestone.id === "string" && typeof milestone.name === "string" && typeof milestone.status === "string"))) {
    throw new TypeError("Productivity Overview response is invalid");
  }
  return {
    "today-tasks": summary.tasks.total
      ? {
          status: "ready", date: summary.today, total: summary.tasks.total,
          completed: summary.tasks.completed, open: summary.tasks.open,
          items: summary.tasks.items.map(({ id, title, status }) => ({ id, title, status })),
        }
      : { status: "empty", message: "No tasks are planned today." },
    "projects-progress": summary.projects.items.length
      ? {
          status: "ready", hasMore: summary.projects.hasMore,
          items: summary.projects.items.map(({ id, name, status, progressPercent, milestones }) => ({
            id, name, status, progressPercent,
            milestones: milestones.map((milestone) => ({ id: milestone.id, name: milestone.name, status: milestone.status })),
          })),
        }
      : { status: "empty", message: "No active projects are available." },
  };
};

export const getFinanceOverviewData = (summary, locale = "it-IT") => {
  if (
    !summary ||
    !Array.isArray(summary.balancesByCurrency) ||
    !Array.isArray(summary.latestTransactions)
  ) {
    throw new TypeError("Finance summary must contain balances and transactions");
  }

  const balances = summary.balancesByCurrency.map((balance) => {
    if (
      typeof balance.currency !== "string" ||
      !/^[A-Z]{3}$/.test(balance.currency) ||
      !["available", "partial", "unavailable"].includes(balance.status) ||
      (balance.amountMinor !== undefined &&
        !Number.isSafeInteger(balance.amountMinor))
    ) {
      throw new TypeError("Finance summary contains an invalid currency balance");
    }
    return {
      currency: balance.currency,
      status: balance.status,
      ...(balance.amountMinor !== undefined
        ? { amountMinor: balance.amountMinor }
        : {}),
      availableAccounts: balance.availableAccounts,
      unavailableAccounts: balance.unavailableAccounts,
    };
  });

  const transactions = summary.latestTransactions.map((transaction) => {
    if (
      typeof transaction.id !== "string" ||
      typeof transaction.description !== "string" ||
      !Number.isSafeInteger(transaction.amountMinor) ||
      typeof transaction.currency !== "string" ||
      !/^[A-Z]{3}$/.test(transaction.currency) ||
      typeof transaction.bookingDate !== "string" ||
      ![null, "income", "expense"].includes(transaction.cashflowKind) ||
      !Number.isSafeInteger(transaction.cashflowMinor) ||
      (!transaction.cashflowKind && !transaction.transferRole)
    ) {
      throw new TypeError("Finance summary contains an invalid transaction");
    }
    const direction = transaction.cashflowKind
      ? transaction.cashflowMinor >= 0
        ? transaction.cashflowKind
        : transaction.cashflowKind === "income"
          ? "expense"
          : "income"
      : "transfer";
    return {
      id: transaction.id,
      description: transaction.description,
      amountMinor: transaction.amountMinor,
      currency: transaction.currency,
      direction,
      date: transaction.bookingDate,
      category:
        transaction.categoryName ||
        (transaction.transferRole ? "Transfer" : transaction.accountName),
    };
  });

  return {
    "finance-balance": {
      status: balances.length ? "ready" : "empty",
      message: balances.length ? undefined : "No Finance accounts are available.",
      balances,
      locale,
    },
    "latest-transactions": {
      status: transactions.length ? "ready" : "empty",
      message: transactions.length
        ? undefined
        : "No Finance transactions are available.",
      transactions,
      locale,
    },
  };
};

export const getJournalOverviewData = (summary, locale = "it-IT") => {
  if (
    !summary ||
    typeof summary.journalDate !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(summary.journalDate) ||
    typeof summary.timezone !== "string" ||
    !["ready", "empty"].includes(summary.status) ||
    !Array.isArray(summary.items) ||
    !Array.isArray(summary.goals) ||
    !isValidTimeZone(summary.timezone) ||
    !summary.items.every(
      (item) =>
        item &&
        typeof item.id === "string" &&
        typeof item.name === "string" &&
        typeof item.completed === "boolean",
    )
  ) {
    throw new TypeError("Journal Overview response is invalid");
  }

  const metricLabels = locale.startsWith("it")
    ? {
        sleepHours: ["Sonno", "h"],
        waterLiters: ["Acqua", "L"],
        steps: ["Passi", "passi"],
        workoutMinutes: ["Movimento", "min"],
      }
    : {
        sleepHours: ["Sleep", "h"],
        waterLiters: ["Water", "L"],
        steps: ["Steps", "steps"],
        workoutMinutes: ["Movement", "min"],
      };
  const items = summary.items.map(({ id, name, completed }) => ({
    id,
    name,
    completed,
  }));
  const goals = summary.goals.map((goal) => {
    const labelAndUnit = metricLabels[goal?.metric];
    if (
      !labelAndUnit ||
      typeof goal.id !== "string" ||
      !Number.isFinite(goal.value) ||
      (goal.target !== null && !Number.isFinite(goal.target)) ||
      goal.module !== "journal"
    ) {
      throw new TypeError("Journal Overview goal is invalid");
    }
    return {
      id: goal.id,
      label: labelAndUnit[0],
      value: goal.value,
      target: goal.target,
      unit: labelAndUnit[1],
      module: "journal",
    };
  });

  return {
    "daily-habits": items.length
      ? { status: "ready", items }
      : { status: "empty", message: "No habits have been added yet." },
    "daily-goals": goals.length
      ? { status: "ready", goals }
      : { status: "empty", message: "No Journal goals have a value today." },
  };
};

const isValidTimeZone = (timeZone) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone }).format(0);
    return true;
  } catch {
    return false;
  }
};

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
