import { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { ProgressBar, WidgetCard } from "../../components/index.js";
import { WidgetDataState } from "../WidgetDataState.jsx";
import { widgetDataPropType } from "../propTypes.js";

const EMPTY_ITEMS = [];

export const DailyHabitsWidget = ({
  data,
  destination = "/private/modules/journal",
  isPreview = false,
  title = "Daily habits",
}) => {
  const [completedIds, setCompletedIds] = useState([]);
  const items =
    data.status === "ready" && Array.isArray(data.items)
      ? data.items
      : EMPTY_ITEMS;

  useEffect(() => {
    setCompletedIds(items.filter((item) => item.completed).map((item) => item.id));
  }, [items]);

  const toggleHabit = (habitId) => {
    setCompletedIds((current) =>
      current.includes(habitId)
        ? current.filter((id) => id !== habitId)
        : [...current, habitId],
    );
  };
  const completedCount = completedIds.length;
  const completion = items.length
    ? Math.round((completedCount / items.length) * 100)
    : 0;

  return (
    <WidgetCard
      action={
        data.status === "ready" && items.length > 0 ? (
          <span className="life-overview-percent">{completion}%</span>
        ) : null
      }
      className="life-overview-widget life-overview-widget--daily-habits"
      module="journal"
      title={title}
    >
      {data.status !== "ready" ? (
        <WidgetDataState data={data} />
      ) : items.length === 0 ? (
        <WidgetDataState
          data={{ status: "empty", message: "No habits have been added yet." }}
        />
      ) : (
        <>
          <ProgressBar
            className="life-overview-habits__progress"
            label={`Daily habits ${completion}% complete`}
            value={completion}
          />
          <ul className="life-overview-habits">
            {items.map((item) => {
              const completed = completedIds.includes(item.id);
              return (
                <li className="life-overview-habit" key={item.id}>
                  <label>
                    <input
                      checked={completed}
                      disabled={!isPreview}
                      onChange={() => toggleHabit(item.id)}
                      type="checkbox"
                    />
                    <span className="life-overview-habit__name">
                      {item.name}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {isPreview && (
            <p className="life-overview-preview-note">Synthetic preview</p>
          )}
          <Link
            className="life-link life-overview-widget__link"
            to={destination}
          >
            Open Journal
          </Link>
        </>
      )}
    </WidgetCard>
  );
};

DailyHabitsWidget.propTypes = {
  data: widgetDataPropType.isRequired,
  destination: PropTypes.string,
  isPreview: PropTypes.bool,
  title: PropTypes.string,
};
