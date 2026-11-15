import { useState } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { Button, WidgetCard } from "../../components/index.js";
import {
  DEFAULT_TIME_ZONE,
  formatDateKey,
  getDateKey,
  getWeekDays,
} from "../data/dates.js";
import { filterAuthorizedModuleItems } from "../entitlements.js";
import {
  overviewModulePropType,
  widgetDataPropType,
} from "../propTypes.js";
import { WidgetDataState } from "../WidgetDataState.jsx";

export const WeeklyCalendarWidget = ({
  data,
  destination = "/private/modules/productivity",
  locale = "it-IT",
  modules,
  now,
  timeZone = DEFAULT_TIME_ZONE,
  title = "Weekly TODOs",
}) => {
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDate, setSelectedDate] = useState(() =>
    getDateKey(now, timeZone),
  );
  const days = getWeekDays(now, timeZone, weekOffset);
  const weekTitle = formatDateKey(days[0].dateKey, locale, {
    month: "long",
    year: "numeric",
  });
  const events =
    data.status === "ready"
      ? filterAuthorizedModuleItems(
          data.events || [],
          modules,
          "productivity",
        )
          .filter((event) => event.date === selectedDate)
          .sort((first, second) =>
            first.startTime.localeCompare(second.startTime),
          )
      : [];
  const allEvents =
    data.status === "ready"
      ? filterAuthorizedModuleItems(
          data.events || [],
          modules,
          "productivity",
        )
      : [];
  const shiftWeek = (offset) => {
    const nextOffset = weekOffset + offset;
    setWeekOffset(nextOffset);
    setSelectedDate(getWeekDays(now, timeZone, nextOffset)[0].dateKey);
  };

  return (
    <WidgetCard
      action={
        <div className="life-overview-calendar__actions">
          <Button
            aria-label="Previous week"
            onClick={() => shiftWeek(-1)}
            variant="secondary"
          >
            ‹
          </Button>
          <Button
            aria-label="Next week"
            onClick={() => shiftWeek(1)}
            variant="secondary"
          >
            ›
          </Button>
        </div>
      }
      className="life-overview-widget life-overview-widget--weekly-calendar"
      module="productivity"
      title={title}
    >
      <div className="life-overview-calendar__heading">
        <p>{weekTitle}</p>
        <span>{timeZone}</span>
      </div>
      <div
        aria-label={`Week of ${weekTitle}`}
        className="life-overview-calendar__days"
        role="group"
      >
        {days.map((day) => (
          <button
            aria-current={day.isToday ? "date" : undefined}
            aria-pressed={selectedDate === day.dateKey}
            className="life-overview-calendar__day"
            key={day.dateKey}
            onClick={() => setSelectedDate(day.dateKey)}
            type="button"
          >
            <span>{day.weekday}</span>
            <strong>{day.dayNumber}</strong>
          </button>
        ))}
      </div>
      {data.status !== "ready" ? (
        <WidgetDataState data={data} />
      ) : allEvents.length === 0 ? (
        <WidgetDataState
          data={{
            status: "empty",
            message: "No scheduled items are available for this week.",
          }}
        />
      ) : events.length === 0 ? (
        <p className="life-overview-state" role="status">
          No items planned for this day.
        </p>
      ) : (
        <ul className="life-overview-calendar__events">
          {events.map((event) => (
            <li
              className="life-overview-calendar__event"
              key={event.id}
              data-module={event.module || "productivity"}
            >
              <time>{event.startTime}</time>
              <span>{event.title}</span>
            </li>
          ))}
        </ul>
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

WeeklyCalendarWidget.propTypes = {
  data: widgetDataPropType.isRequired,
  destination: PropTypes.string,
  locale: PropTypes.string,
  modules: overviewModulePropType.isRequired,
  now: PropTypes.instanceOf(Date).isRequired,
  timeZone: PropTypes.string,
  title: PropTypes.string,
};
