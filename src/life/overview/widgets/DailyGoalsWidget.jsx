import PropTypes from "prop-types";
import { ModuleTheme, ProgressBar, WidgetCard } from "../../components/index.js";
import { getGoalProgress } from "../data/widgetData.js";
import { WidgetDataState } from "../WidgetDataState.jsx";
import {
  overviewModulePropType,
  widgetDataPropType,
} from "../propTypes.js";
import { filterAuthorizedGoalMetrics } from "../entitlements.js";

export const DailyGoalsWidget = ({
  data,
  isPreview = false,
  modules,
  title = "Daily Goals",
}) => {
  if (data.status !== "ready") {
    return (
      <WidgetCard
        className="life-overview-widget life-overview-widget--daily-goals"
        module="overview"
        title={title}
      >
        <WidgetDataState data={data} />
      </WidgetCard>
    );
  }

  const goals = filterAuthorizedGoalMetrics(data.goals || [], modules);

  return (
    <WidgetCard
      className="life-overview-widget life-overview-widget--daily-goals"
      module="overview"
      title={title}
    >
      {goals.length === 0 ? (
        <WidgetDataState
          data={{
            status: "empty",
            message: "No goals are available for the enabled modules.",
          }}
        />
      ) : (
        <div className="life-overview-goals">
          <div
            aria-hidden="true"
            className="life-overview-goals__illustration"
          >
            <span />
          </div>
          <ul className="life-overview-goals__list">
            {goals.map((goal) => {
              const progress = getGoalProgress(goal.value, goal.target);
              return (
                <li className="life-overview-goal" key={goal.id}>
                  <div className="life-overview-goal__label">
                    <span>{goal.label}</span>
                    <span>
                      {goal.value}
                      {goal.unit ? ` ${goal.unit}` : ""}
                      {progress === null
                        ? " · target not set"
                        : ` / ${goal.target}${goal.unit ? ` ${goal.unit}` : ""}`}
                    </span>
                  </div>
                  {progress !== null && (
                    <ModuleTheme
                      as="div"
                      className="life-overview-goal__meter"
                      module={goal.module}
                    >
                      <ProgressBar
                        label={`${goal.label} progress`}
                        value={progress}
                      />
                    </ModuleTheme>
                  )}
                  {!progress && progress !== 0 && (
                    <p className="life-overview-muted">
                      A target is required to calculate progress.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          {isPreview && (
            <p className="life-overview-preview-note">Illustrative data only</p>
          )}
        </div>
      )}
    </WidgetCard>
  );
};

DailyGoalsWidget.propTypes = {
  data: widgetDataPropType.isRequired,
  isPreview: PropTypes.bool,
  modules: overviewModulePropType.isRequired,
  title: PropTypes.string,
};
