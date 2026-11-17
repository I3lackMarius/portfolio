import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { WidgetCard } from "../../components/index.js";
import { WidgetDataState } from "../WidgetDataState.jsx";
import { widgetDataPropType } from "../propTypes.js";

export const TodayTasksWidget = ({ data, destination, title }) => (
  <WidgetCard className="life-overview-widget" module="productivity" title={title}>
    {data.status !== "ready" ? <WidgetDataState data={data} /> : <>
      <p>{data.date} · {data.total} planned · {data.completed} completed · {data.open} open</p>
      <ul>{data.items.map((task) => <li key={task.id}>{task.title} · {task.status}</li>)}</ul>
      {data.total > data.items.length && <p>Showing the first five tasks.</p>}
    </>}
    <Link className="life-link life-overview-widget__link" to={destination}>Open Productivity</Link>
  </WidgetCard>
);

export const ProjectsProgressWidget = ({ data, destination, title }) => (
  <WidgetCard className="life-overview-widget" module="productivity" title={title}>
    {data.status !== "ready" ? <WidgetDataState data={data} /> : <>
      <ul>{data.items.map((project) => <li key={project.id}>
        <strong>{project.name}</strong> · {project.status} · {project.progressPercent == null ? "Unavailable" : `${Math.round(project.progressPercent)}%`}
        {project.milestones.length > 0 && <ul>{project.milestones.map((item) => <li key={item.id}>{item.name} · {item.status}</li>)}</ul>}
      </li>)}</ul>
      {data.hasMore && <p>Showing the first five active projects.</p>}
      <p>Progress = completed / all non-archived linked tasks. Up to three milestones per project.</p>
    </>}
    <Link className="life-link life-overview-widget__link" to={destination}>Open Productivity</Link>
  </WidgetCard>
);

TodayTasksWidget.propTypes = {
  data: widgetDataPropType.isRequired,
  destination: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
};

ProjectsProgressWidget.propTypes = {
  data: widgetDataPropType.isRequired,
  destination: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
};
