import { ActivityWidget } from "./widgets/ActivityWidget.jsx";
import { DailyGoalsWidget } from "./widgets/DailyGoalsWidget.jsx";
import { DailyHabitsWidget } from "./widgets/DailyHabitsWidget.jsx";
import { DailyQuoteWidget } from "./widgets/DailyQuoteWidget.jsx";
import { FinanceBalanceWidget } from "./widgets/FinanceBalanceWidget.jsx";
import { LatestTransactionsWidget } from "./widgets/LatestTransactionsWidget.jsx";
import { WeeklyCalendarWidget } from "./widgets/WeeklyCalendarWidget.jsx";
import { ProjectsProgressWidget, TodayTasksWidget } from "./widgets/ProductivityWidgets.jsx";
import { HealthTodayWidget, NutritionSummaryWidget, WorkoutProgressWidget } from "./widgets/HealthWidgets.jsx";
import {
  filterAuthorizedGoalMetrics,
  isOverviewModuleEntitled,
} from "./entitlements.js";

export { filterAuthorizedGoalMetrics, isOverviewModuleEntitled };

export const overviewWidgetRegistry = Object.freeze([
  {
    id: "daily-habits",
    title: "Daily habits",
    module: "journal",
    requiredModules: [],
    gridArea: "habits",
    dataAvailability: "journal-source-pending",
    destination: "/private/modules/journal",
    component: DailyHabitsWidget,
  },
  {
    id: "finance-balance",
    title: "Bank Card",
    module: "finance",
    requiredModules: [],
    gridArea: "wallet",
    dataAvailability: "finance-source-pending",
    destination: "/private/modules/finance",
    component: FinanceBalanceWidget,
  },
  {
    id: "daily-goals",
    title: "Daily Goals",
    module: null,
    requiredModules: [],
    anyOfModules: ["health", "journal"],
    gridArea: "goals",
    dataAvailability: "module-sources-pending",
    destination: null,
    component: DailyGoalsWidget,
  },
  {
    id: "latest-transactions",
    title: "Latest Transactions",
    module: "finance",
    requiredModules: [],
    gridArea: "transactions",
    dataAvailability: "finance-source-pending",
    destination: "/private/modules/finance",
    component: LatestTransactionsWidget,
  },
  {
    id: "weekly-calendar",
    title: "Weekly TODOs",
    module: "productivity",
    requiredModules: [],
    gridArea: "calendar",
    dataAvailability: "productivity-source-pending",
    destination: "/private/modules/productivity",
    component: WeeklyCalendarWidget,
  },
  {
    id: "activity",
    title: "Activity / Growth",
    module: "productivity",
    requiredModules: [],
    gridArea: "activity",
    dataAvailability: "productivity-source-pending",
    destination: "/private/modules/productivity",
    component: ActivityWidget,
  },
  {
    id: "today-tasks",
    title: "Today's tasks",
    module: "productivity",
    requiredModules: [],
    gridArea: "today",
    dataAvailability: "live",
    destination: "/private/modules/productivity",
    component: TodayTasksWidget,
  },
  {
    id: "projects-progress",
    title: "Active projects",
    module: "productivity",
    requiredModules: [],
    gridArea: "projects",
    dataAvailability: "live",
    destination: "/private/modules/productivity",
    component: ProjectsProgressWidget,
  },
  {
    id: "health-today", title: "Health today", module: "health", requiredModules: [],
    gridArea: "health", dataAvailability: "live", destination: "/private/modules/health", component: HealthTodayWidget,
  },
  {
    id: "workout-progress", title: "Workout progress", module: "health", requiredModules: [],
    gridArea: "workouts", dataAvailability: "live", destination: "/private/modules/health", component: WorkoutProgressWidget,
  },
  {
    id: "nutrition-summary", title: "Nutrition summary", module: "health", requiredModules: [],
    gridArea: "nutrition", dataAvailability: "live", destination: "/private/modules/health", component: NutritionSummaryWidget,
  },
  {
    id: "daily-quote",
    title: "Today's Quote",
    module: null,
    requiredModules: [],
    gridArea: "quote",
    dataAvailability: "local",
    destination: null,
    component: DailyQuoteWidget,
  },
].map((definition) => Object.freeze(definition)));

export const getAuthorizedOverviewWidgets = (modules = []) => {
  if (!Array.isArray(modules)) return [];

  return overviewWidgetRegistry.filter((widget) => {
    if (widget.module && !isOverviewModuleEntitled(modules, widget.module)) {
      return false;
    }
    if (!widget.module && !widget.anyOfModules) return true;

    return (
      widget.requiredModules.every((moduleKey) =>
        isOverviewModuleEntitled(modules, moduleKey),
      ) &&
      (!widget.anyOfModules ||
        widget.anyOfModules.some((moduleKey) =>
          isOverviewModuleEntitled(modules, moduleKey),
        ))
    );
  });
};

export const getOverviewGridMode = (widgets, modules = []) => {
  const ids = new Set(widgets.map(({ id }) => id));
  const fullComposition = overviewWidgetRegistry.every(({ id }) =>
    ids.has(id),
  );
  if (fullComposition) return "full";

  const entitledModules = modules
    .filter((module) => module?.entitled === true)
    .map((module) => module.key);
  if (
    entitledModules.length === 1 &&
    entitledModules[0] === "finance"
  ) {
    return "finance-only";
  }
  return "adaptive";
};
