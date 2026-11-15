import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { WidgetCard } from "../../components/index.js";
import { moduleTokens } from "../../designTokens.js";
import { filterAuthorizedModuleItems } from "../entitlements.js";
import {
  overviewModulePropType,
  widgetDataPropType,
} from "../propTypes.js";
import { WidgetDataState } from "../WidgetDataState.jsx";

const getSeriesColor = (module) =>
  moduleTokens[module]?.accent || moduleTokens.productivity.accent;

const getPoints = (values, maxValue) =>
  values
    .map((value, index) => {
      const x = values.length < 2 ? 50 : (index / (values.length - 1)) * 100;
      const y = 100 - (value / maxValue) * 90;
      return `${x},${y}`;
    })
    .join(" ");

export const ActivityWidget = ({
  data,
  destination = "/private/modules/productivity",
  modules,
  title = "Activity / Growth",
}) => {
  const series =
    data.status === "ready"
      ? filterAuthorizedModuleItems(
          data.series || [],
          modules,
          "productivity",
        )
      : [];
  const labels = data.labels || [];
  if (
    series.some(
      (entry) =>
        !Array.isArray(entry.values) ||
        entry.values.length !== labels.length ||
        entry.values.some((value) => !Number.isFinite(value) || value < 0),
    )
  ) {
    throw new TypeError(
      "Activity series must contain non-negative finite values for every label",
    );
  }
  const maxValue = Math.max(
    1,
    ...series.flatMap(({ values }) =>
      Array.isArray(values) ? values.filter(Number.isFinite) : [],
    ),
  );

  return (
    <WidgetCard
      className="life-overview-widget life-overview-widget--activity"
      module="productivity"
      title={title}
    >
      {data.status !== "ready" ? (
        <WidgetDataState data={data} />
      ) : series.length === 0 || labels.length === 0 ? (
        <WidgetDataState
          data={{
            status: "empty",
            message: "No activity series are available yet.",
          }}
        />
      ) : (
        <figure className="life-overview-chart">
          <svg
            aria-label={`Activity chart with ${labels.length} time points`}
            className="life-overview-chart__plot"
            role="img"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            {[25, 50, 75].map((line) => (
              <line
                key={line}
                x1="0"
                x2="100"
                y1={line}
                y2={line}
                className="life-overview-chart__gridline"
              />
            ))}
            {series.map((entry) => (
              <polyline
                key={entry.id}
                fill="none"
                points={getPoints(entry.values, maxValue)}
                stroke={getSeriesColor(entry.module || "productivity")}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          <figcaption className="life-overview-chart__legend">
            {series.map((entry) => (
              <span key={entry.id}>
                <i
                  aria-hidden="true"
                  style={{
                    backgroundColor: getSeriesColor(
                      entry.module || "productivity",
                    ),
                  }}
                />
                {entry.label} ({entry.unit})
              </span>
            ))}
          </figcaption>
          <ol className="life-sr-only">
            {labels.map((label, index) => (
              <li key={`${label}-${index}`}>
                {label}:{" "}
                {series
                  .map((entry) => `${entry.label} ${entry.values[index] ?? "—"}`)
                  .join(", ")}
              </li>
            ))}
          </ol>
        </figure>
      )}
      <Link
        className="life-link life-overview-widget__link"
        to={destination}
      >
        Open Productivity
      </Link>
    </WidgetCard>
  );
};

ActivityWidget.propTypes = {
  data: widgetDataPropType.isRequired,
  destination: PropTypes.string,
  modules: overviewModulePropType.isRequired,
  title: PropTypes.string,
};
