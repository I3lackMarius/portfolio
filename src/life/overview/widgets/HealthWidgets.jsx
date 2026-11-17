import i18next from "i18next";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { WidgetCard } from "../../components/index.js";
import { WidgetDataState } from "../WidgetDataState.jsx";
import { widgetDataPropType } from "../propTypes.js";

const words = {
  en: { open: "Open Health", missing: "Not recorded", water: "Water", sleep: "Sleep", steps: "Steps", activity: "Activity",
    target: "Target", completed: "Completed this week", recent: "Recent sessions", none: "No completed sessions", meals: "Meals recorded",
    calories: "Calories", protein: "Protein", partial: "Partial" },
  it: { open: "Apri Salute", missing: "Non registrato", water: "Acqua", sleep: "Sonno", steps: "Passi", activity: "Attività",
    target: "Obiettivo", completed: "Completate questa settimana", recent: "Sessioni recenti", none: "Nessuna sessione completata", meals: "Pasti registrati",
    calories: "Calorie", protein: "Proteine", partial: "Parziale" },
};

const text = () => i18next.language?.startsWith("it") ? words.it : words.en;
const shell = (data, destination, title, content) => <WidgetCard className="life-overview-widget" module="health" title={title}>
  {data.status !== "ready" ? <WidgetDataState data={data} /> : content}
  <Link className="life-link life-overview-widget__link" to={destination}>{text().open}</Link>
</WidgetCard>;

export const HealthTodayWidget = ({ data, destination, title }) => {
  const t = text();
  return shell(data, destination, title, data.status === "ready" && <ul>
    {[["waterLiters", "water", "L"], ["sleepHours", "sleep", "h"], ["steps", "steps", ""], ["workoutMinutes", "activity", "min"]].map(([field, label, unit]) =>
      <li key={field}>{t[label]}: {data.wellbeing[field] ?? t.missing} {unit}{data.targets[field] != null ? ` · ${t.target}: ${data.targets[field]} ${unit}` : ""}</li>)}
  </ul>);
};

export const WorkoutProgressWidget = ({ data, destination, title }) => {
  const t = text();
  return shell(data, destination, title, data.status === "ready" && <>
    <p>{t.completed}: {data.completedSessions} ({data.from} – {data.date})</p>
    <p>{t.recent}:</p>
    {data.recent.length ? <ul>{data.recent.map((item, index) => <li key={`${item.date}-${index}`}>{item.date} · {item.durationMinutes ?? t.missing} min</li>)}</ul> : <p>{t.none}</p>}
  </>);
};

export const NutritionSummaryWidget = ({ data, destination, title }) => {
  const t = text();
  return shell(data, destination, title, data.status === "ready" && <ul>
    <li>{t.meals}: {data.mealCount}</li>
    {[["calories", "kcal"], ["protein", "g"]].map(([field, unit]) => <li key={field}>{t[field]}: {data[field].value ?? t.missing} {unit}{data[field].value != null && !data[field].complete ? ` (${t.partial})` : ""}{data.targets[field] != null ? ` · ${t.target}: ${data.targets[field]} ${unit}` : ""}</li>)}
  </ul>);
};

const props = { data: widgetDataPropType.isRequired, destination: PropTypes.string.isRequired, title: PropTypes.string.isRequired };
HealthTodayWidget.propTypes = props;
WorkoutProgressWidget.propTypes = props;
NutritionSummaryWidget.propTypes = props;
