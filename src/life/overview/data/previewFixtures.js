import {
  DEFAULT_TIME_ZONE,
  formatDateKey,
  getDateKey,
  getWeekDays,
  shiftDateKey,
} from "./dates.js";
import { getAuthorizedOverviewWidgets } from "../overviewRegistry.js";
import { getDailyQuote } from "./widgetData.js";

export const PREVIEW_SCENARIOS = Object.freeze([
  { value: "ready", label: "Illustrative data" },
  { value: "loading", label: "Loading states" },
  { value: "empty", label: "Empty states" },
  { value: "unavailable", label: "Unavailable sources" },
  { value: "error", label: "Error states" },
]);

const habits = Object.freeze([
  { id: "wake", name: "Sveglia", completed: true },
  { id: "training", name: "Allenamento", completed: false },
  { id: "reading", name: "Lettura / Studio", completed: true },
  { id: "planning", name: "Pianificazione", completed: true },
  { id: "budget", name: "Budget tracking", completed: false },
  { id: "project", name: "Progetto personale", completed: true },
  { id: "alcohol", name: "No alcol", completed: true },
  { id: "cold-shower", name: "Doccia fredda", completed: false },
  { id: "social", name: "Social sotto controllo", completed: false },
]);

const makeTransactions = (today) => [
  {
    id: "tx-restaurant",
    description: "Ristorante",
    category: "Tempo libero",
    date: shiftDateKey(today, -1),
    amountMinor: 2700,
    currency: "EUR",
    direction: "expense",
  },
  {
    id: "tx-transport",
    description: "Rifornimento",
    category: "Trasporti",
    date: shiftDateKey(today, -2),
    amountMinor: 3500,
    currency: "EUR",
    direction: "expense",
  },
  {
    id: "tx-home",
    description: "Mutuo",
    category: "Casa",
    date: shiftDateKey(today, -3),
    amountMinor: 25000,
    currency: "EUR",
    direction: "expense",
  },
  {
    id: "tx-groceries",
    description: "Supermercato",
    category: "Alimentari",
    date: shiftDateKey(today, -4),
    amountMinor: 4860,
    currency: "EUR",
    direction: "expense",
  },
  {
    id: "tx-income",
    description: "Stipendio",
    category: "Entrate",
    date: shiftDateKey(today, -5),
    amountMinor: 185000,
    currency: "EUR",
    direction: "income",
  },
];

const makeCalendarEvents = (week) => [
  {
    id: "event-routine",
    date: week[0].dateKey,
    startTime: "07:00",
    title: "Routine mattutina",
    module: "productivity",
  },
  {
    id: "event-study",
    date: week[1].dateKey,
    startTime: "09:00",
    title: "Studio / formazione",
    module: "productivity",
  },
  {
    id: "event-life",
    date: week[2].dateKey,
    startTime: "10:00",
    title: "Life2.0",
    module: "productivity",
  },
  {
    id: "event-training",
    date: week[5].dateKey,
    startTime: "08:00",
    title: "Allenamento",
    module: "health",
  },
  {
    id: "event-project",
    date: week[3].dateKey,
    startTime: "10:00",
    title: "Progetto personale",
    module: "journal",
  },
  {
    id: "event-planning",
    date: week[4].dateKey,
    startTime: "20:00",
    title: "Pianificazione",
    module: "journal",
  },
];

const readyFixture = (id, today, week) => {
  switch (id) {
    case "daily-habits":
      return { status: "ready", items: habits.map((habit) => ({ ...habit })) };
    case "finance-balance":
      return {
        status: "ready",
        accountLabel: "Life Finance · demo",
        money: { amountMinor: 323000, currency: "EUR" },
        locale: "it-IT",
      };
    case "daily-goals":
      return {
        status: "ready",
        goals: [
          {
            id: "water",
            label: "Water",
            value: 2,
            target: 3,
            unit: "L",
            module: "health",
          },
          {
            id: "sleep",
            label: "Sleep",
            value: 8,
            target: 8,
            unit: "h",
            module: "health",
          },
          {
            id: "steps",
            label: "Steps",
            value: 9000,
            target: 10000,
            unit: "steps",
            module: "health",
          },
          {
            id: "training-goal",
            label: "Training",
            value: 0,
            target: 60,
            unit: "min",
            module: "health",
          },
          {
            id: "habit-goal",
            label: "Habits",
            value: 5,
            target: 9,
            unit: "",
            module: "journal",
          },
        ],
      };
    case "latest-transactions":
      return { status: "ready", transactions: makeTransactions(today) };
    case "weekly-calendar":
      return { status: "ready", events: makeCalendarEvents(week) };
    case "activity":
      return {
        status: "ready",
        labels: week.map(({ dateKey }) =>
          formatDateKey(dateKey, "it-IT", { day: "numeric" }),
        ),
        series: [
          {
            id: "reading",
            label: "Reading",
            module: "journal",
            unit: "min",
            values: [25, 18, 42, 34, 20, 45, 28],
          },
          {
            id: "gym",
            label: "Gym",
            module: "health",
            unit: "min",
            values: [32, 54, 28, 38, 22, 42, 35],
          },
          {
            id: "meditation",
            label: "Meditation",
            module: "health",
            unit: "min",
            values: [18, 26, 12, 21, 17, 29, 23],
          },
        ],
      };
    case "today-tasks":
      return { status: "ready", date: today, total: 1, completed: 0, open: 1,
        items: [{ id: "preview-task", title: "Example task", status: "todo" }] };
    case "projects-progress":
      return { status: "ready", hasMore: false, items: [{
        id: "preview-project", name: "Example project", status: "active", progressPercent: 50,
        milestones: [{ id: "preview-milestone", name: "Example milestone", status: "planned" }],
      }] };
    case "health-today":
      return { status: "ready", wellbeing: { waterLiters: 2, sleepHours: 8, steps: 8000, workoutMinutes: 45 },
        targets: { waterLiters: 2, sleepHours: 8, steps: 8000, workoutMinutes: 30 } };
    case "workout-progress":
      return { status: "ready", date: today, from: week[0].dateKey, completedSessions: 1, recent: [{ date: today, durationMinutes: 45 }] };
    case "nutrition-summary":
      return { status: "ready", mealCount: 1, calories: { value: 300, complete: true }, protein: { value: 15, complete: true },
        targets: { calories: null, protein: null } };
    case "daily-quote":
      return { status: "ready", ...getDailyQuote(today) };
    default:
      throw new RangeError(`Unknown Overview widget fixture: ${id}`);
  }
};

const scenarioFixture = (scenario, id, today, week) => {
  if (scenario === "loading") {
    return { status: "loading", message: "Loading synthetic preview data…" };
  }
  if (scenario === "empty") {
    return { status: "empty", message: "No illustrative items are configured." };
  }
  if (scenario === "error") {
    return { status: "error", message: "Synthetic preview error state." };
  }
  if (scenario === "unavailable") {
    return {
      status: "unavailable",
      message: "No live source is connected to this preview.",
    };
  }
  return readyFixture(id, today, week);
};

export const buildPreviewData = (
  modules,
  scenario = "ready",
  now = new Date(),
  timeZone = DEFAULT_TIME_ZONE,
) => {
  if (!PREVIEW_SCENARIOS.some(({ value }) => value === scenario)) {
    throw new RangeError(`Unknown Overview preview scenario: ${scenario}`);
  }

  const todayKey = getDateKey(now, timeZone);
  const week = getWeekDays(now, timeZone);
  const authorizedWidgets = getAuthorizedOverviewWidgets(modules);

  return Object.fromEntries(
    authorizedWidgets.map(({ id }) => [
      id,
      id === "daily-quote"
        ? readyFixture(id, todayKey, week)
        : scenarioFixture(scenario, id, todayKey, week),
    ]),
  );
};
