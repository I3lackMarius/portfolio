import PropTypes from "prop-types";
import { ProgressBar } from "../components/index.js";
import { getDateKey, getDayProgress, DEFAULT_TIME_ZONE } from "./data/dates.js";
import {
  filterAuthorizedGoalMetrics,
  filterAuthorizedModuleItems,
} from "./entitlements.js";
import {
  getAuthorizedOverviewWidgets,
  getOverviewGridMode,
} from "./overviewRegistry.js";
import {
  overviewModulePropType,
  widgetDataPropType,
} from "./propTypes.js";
import "./overview.css";

const resolveLocale = (locale) =>
  locale?.startsWith("it") ? "it-IT" : "en-GB";

const getDateDisplay = (date, timeZone, locale) => {
  const parts = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    timeZone,
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
};

export const OverviewDashboard = ({
  dataByWidget,
  isPreview = false,
  locale = "en-GB",
  modules,
  now,
  timeZone = DEFAULT_TIME_ZONE,
  userName = "",
  toolbar,
}) => {
  const widgets = getAuthorizedOverviewWidgets(modules);
  const gridMode = getOverviewGridMode(widgets, modules);
  const dateDisplay = getDateDisplay(now, timeZone, resolveLocale(locale));
  const dateKey = getDateKey(now, timeZone);
  const dayProgress = getDayProgress(now, timeZone);
  const fullDate = new Intl.DateTimeFormat(resolveLocale(locale), {
    dateStyle: "full",
    timeZone,
  }).format(now);

  const getWidgetData = (widget) => {
    if (!Object.hasOwn(dataByWidget, widget.id)) {
      throw new Error(`Missing data state for Overview widget "${widget.id}"`);
    }

    const data = dataByWidget[widget.id];
    if (data.status !== "ready") return data;
    if (widget.id === "daily-goals") {
      return {
        ...data,
        goals: filterAuthorizedGoalMetrics(data.goals || [], modules),
      };
    }
    if (widget.id === "weekly-calendar") {
      return {
        ...data,
        events: filterAuthorizedModuleItems(
          data.events || [],
          modules,
          "productivity",
        ),
      };
    }
    if (widget.id === "activity") {
      return {
        ...data,
        series: filterAuthorizedModuleItems(
          data.series || [],
          modules,
          "productivity",
        ),
      };
    }
    return data;
  };

  return (
    <section
      aria-labelledby="life-overview-title"
      className="life-overview-page"
      data-testid="overview-dashboard"
    >
      <header className="life-overview-summary">
        <div
          aria-label={fullDate}
          className="life-overview-summary__date"
        >
          <span>{dateDisplay.month}</span>
          <strong>{dateDisplay.day}</strong>
        </div>
        <div className="life-overview-summary__welcome">
          <p className="life-eyebrow">
            {userName ? `Welcome back, ${userName}` : "Welcome back"}
          </p>
          <h1 id="life-overview-title">Overview</h1>
          <time dateTime={dateKey}>{fullDate}</time>
        </div>
        <div className="life-overview-summary__tasks" role="status">
          <span>Tasks remaining</span>
          <strong>{dataByWidget["today-tasks"]?.status === "ready"
            ? dataByWidget["today-tasks"].open
            : dataByWidget["today-tasks"]?.status === "empty" ? 0 : "Unavailable"}</strong>
          <small>
            {dataByWidget["today-tasks"]?.status === "ready" || dataByWidget["today-tasks"]?.status === "empty"
              ? "Open tasks planned today."
              : modules.some((module) => module.key === "productivity" && module.entitled === true)
                ? "Productivity data is not available."
                : "Productivity is not enabled for this workspace."}
          </small>
        </div>
        <div className="life-overview-summary__progress">
          <span>Day progress</span>
          <ProgressBar
            label={`Day progress ${Math.round(dayProgress)}%`}
            showValue
            value={dayProgress}
          />
        </div>
        {toolbar && (
          <div className="life-overview-summary__toolbar">{toolbar}</div>
        )}
      </header>

      <div
        className={`life-overview-grid life-overview-grid--${gridMode}`}
        data-layout={gridMode}
        data-testid="overview-grid"
      >
        {widgets.map((widget) => {
          const Component = widget.component;
          const widgetData = getWidgetData(widget);
          const widgetProps = {
            data: widgetData,
            destination: widget.destination || undefined,
            isPreview,
            title: widget.title,
          };

          if (["daily-goals", "weekly-calendar", "activity"].includes(widget.id)) {
            widgetProps.modules = modules;
          }
          if (widget.id === "weekly-calendar") {
            widgetProps.now = now;
            widgetProps.timeZone = timeZone;
            widgetProps.locale = resolveLocale(locale);
          }

          return (
            <div
              className={`life-overview-grid__item life-overview-grid__item--${widget.id}`}
              data-testid={`overview-widget-${widget.id}`}
              key={widget.id}
            >
              <Component {...widgetProps} />
            </div>
          );
        })}
      </div>
    </section>
  );
};

OverviewDashboard.propTypes = {
  dataByWidget: PropTypes.objectOf(widgetDataPropType).isRequired,
  isPreview: PropTypes.bool,
  locale: PropTypes.string,
  modules: overviewModulePropType.isRequired,
  now: PropTypes.instanceOf(Date).isRequired,
  timeZone: PropTypes.string,
  userName: PropTypes.string,
  toolbar: PropTypes.node,
};
