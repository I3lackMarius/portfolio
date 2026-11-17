import { useEffect, useState } from "react";
import i18next from "i18next";
import PropTypes from "prop-types";
import { api } from "../../services/api.js";
import { Button, SelectField, TextField, WidgetCard } from "../components/index.js";
import { getDateKey, shiftDateKey } from "../overview/data/dates.js";
import { displayMeasurement, measurementUnit } from "./units.js";

const words = {
  en: {
    title: "Health analytics", period: "Period", last7: "Last 7 days", last30: "Last 30 days",
    currentWeek: "Current week", currentMonth: "Current month", previousMonth: "Previous month", custom: "Custom",
    from: "From", to: "To", apply: "Apply period", invalidRange: "Enter a valid period of at most 366 days.", missing: "Not recorded", samples: "observations", loading: "Loading analytics…",
    error: "Health analytics could not be loaded.", reload: "Reload",
    body: "Body", latestWeight: "Latest recorded weight", meanWeight: "Average recorded weight", weightChange: "Weight change (last minus first)",
    workouts: "Workouts", count: "Completed sessions", minutes: "Session minutes", average: "Average session duration", partial: "Partial",
    exercise: "Exercise progression", set: "Completed sets", volume: "Volume (kg × reps)", max: "Maximum weight (kg)",
    nutrition: "Nutrition", days: "Days with meals", meals: "Recorded meals", partialDays: "partial days",
    calories: "Calories (kcal)", protein: "Protein (g)", carbohydrates: "Carbohydrates (g)", fat: "Fat (g)", fiber: "Fiber (g)",
    lifestyle: "Shared lifestyle", sleepHours: "Sleep (hours)", waterLiters: "Water (liters)", steps: "Steps",
    workoutMinutes: "Daily activity (minutes)", goals: "Active goals",
    note: "Averages include only recorded values. Workout session minutes and shared daily activity are separate; they are not added.",
  },
  it: {
    title: "Analisi salute", period: "Periodo", last7: "Ultimi 7 giorni", last30: "Ultimi 30 giorni",
    currentWeek: "Settimana corrente", currentMonth: "Mese corrente", previousMonth: "Mese precedente", custom: "Personalizzato",
    from: "Dal", to: "Al", apply: "Applica periodo", invalidRange: "Inserisci un periodo valido di massimo 366 giorni.", missing: "Non registrato", samples: "osservazioni", loading: "Caricamento analisi…",
    error: "Impossibile caricare le analisi.", reload: "Ricarica",
    body: "Corpo", latestWeight: "Ultimo peso registrato", meanWeight: "Media dei pesi registrati", weightChange: "Variazione peso (ultimo meno primo)",
    workouts: "Allenamenti", count: "Sessioni completate", minutes: "Minuti delle sessioni", average: "Durata media sessioni", partial: "Parziale",
    exercise: "Progressione esercizi", set: "Serie completate", volume: "Volume (kg × ripetizioni)", max: "Carico massimo (kg)",
    nutrition: "Alimentazione", days: "Giorni con pasti", meals: "Pasti registrati", partialDays: "giorni parziali",
    calories: "Calorie (kcal)", protein: "Proteine (g)", carbohydrates: "Carboidrati (g)", fat: "Grassi (g)", fiber: "Fibre (g)",
    lifestyle: "Stile di vita condiviso", sleepHours: "Sonno (ore)", waterLiters: "Acqua (litri)", steps: "Passi",
    workoutMinutes: "Attività giornaliera (minuti)", goals: "Obiettivi attivi",
    note: "Le medie includono solo valori registrati. I minuti delle sessioni e l'attività giornaliera condivisa sono separati e non vengono sommati.",
  },
};

const periodRange = (period, today) => {
  if (period === "last7") return { from: shiftDateKey(today, -6), to: today };
  if (period === "last30") return { from: shiftDateKey(today, -29), to: today };
  const date = new Date(`${today}T12:00:00Z`);
  if (period === "currentWeek") return { from: shiftDateKey(today, -((date.getUTCDay() + 6) % 7)), to: today };
  const first = `${today.slice(0, 7)}-01`;
  if (period === "currentMonth") return { from: first, to: today };
  const last = shiftDateKey(first, -1);
  return { from: `${last.slice(0, 7)}-01`, to: last };
};

export const HealthAnalytics = ({ tenantId, timezone, units }) => {
  const text = i18next.language?.startsWith("it") ? words.it : words.en;
  const [period, setPeriod] = useState("last30");
  const [range, setRange] = useState(() => periodRange("last30", getDateKey(new Date(), timezone)));
  const [draft, setDraft] = useState(range);
  const [rangeError, setRangeError] = useState(false);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setData(null); setError(false);
    api.get("/life/v1/health/analytics", { params: { tenantId, ...range }, signal: controller.signal })
      .then((response) => { if (!controller.signal.aborted) setData(response.data); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [tenantId, range, reload]);
  const formatWeight = (value) => value == null ? text.missing : `${displayMeasurement(value, "weightKg", units)} ${measurementUnit("kg", units)}`;
  const sample = (value) => `${value.value ?? text.missing} (${value.samples} ${text.samples})`;
  const applyRange = (event) => {
    event.preventDefault();
    const from = Date.parse(`${draft.from}T00:00:00Z`);
    const to = Date.parse(`${draft.to}T00:00:00Z`);
    if (!Number.isFinite(from) || !Number.isFinite(to) || from > to || to - from >= 366 * 86400000) {
      setRangeError(true);
      return;
    }
    setRangeError(false);
    setRange(draft);
  };
  return <div>
    <WidgetCard module="health" title={text.title} description={text.note}>
      <form className="health-form" onSubmit={applyRange}>
        <SelectField label={text.period} value={period} options={["last7", "last30", "currentWeek", "currentMonth", "previousMonth", "custom"].map((value) => ({ value, label: text[value] }))} onChange={(event) => {
          const value = event.target.value; setPeriod(value);
          setRangeError(false);
          if (value !== "custom") {
            const next = periodRange(value, getDateKey(new Date(), timezone));
            setDraft(next); setRange(next);
          }
        }} />
        <TextField type="date" label={text.from} value={draft.from} onChange={(event) => { setPeriod("custom"); setDraft({ ...draft, from: event.target.value }); }} required />
        <TextField type="date" label={text.to} value={draft.to} onChange={(event) => { setPeriod("custom"); setDraft({ ...draft, to: event.target.value }); }} required />
        {period === "custom" && <Button type="submit">{text.apply}</Button>}
        {rangeError && <p className="life-notice" role="alert">{text.invalidRange}</p>}
      </form>
      {error ? <p className="life-notice" role="alert">{text.error} <Button variant="ghost" onClick={() => setReload((value) => value + 1)}>{text.reload}</Button></p> : !data ? <p role="status">{text.loading}</p> : <>
        <p>{data.from} – {data.to} · {text.goals}: {data.activeGoals}</p>
        <h3>{text.body}</h3>
        <p>{text.latestWeight}: {data.body.latestWeight ? `${formatWeight(data.body.latestWeight.weightKg)} (${data.body.latestWeight.date})` : text.missing}<br />
          {text.meanWeight}: {formatWeight(data.body.meanWeight.value)} ({data.body.meanWeight.samples} {text.samples})<br />
          {text.weightChange}: {formatWeight(data.body.changeKg)}</p>
        <h3>{text.workouts}</h3>
        <p>{text.count}: {data.workouts.completedSessions} · {text.minutes}: {data.workouts.totalMinutes ?? text.missing}
          {!data.workouts.durationComplete && data.workouts.completedSessions ? ` (${text.partial})` : ""} · {text.average}: {data.workouts.averageDuration ?? text.missing}</p>
        <h4>{text.exercise}</h4>
        {data.workouts.exercises.length ? <ul className="health-list">{data.workouts.exercises.map((item, index) => <li key={`${item.sessionId}-${index}`}><div>{item.date} · {item.exerciseSnapshot.name}: {text.set} {item.sets}, {text.volume} {item.volumeKg ?? text.missing}{item.sets && !item.volumeComplete ? ` (${text.partial})` : ""}, {text.max} {item.maxWeightKg ?? text.missing}</div></li>)}</ul> : <p>{text.missing}</p>}
        <h3>{text.nutrition}</h3><p>{text.days}: {data.nutrition.recordedDays} · {text.meals}: {data.nutrition.mealCount}</p>
        <ul className="health-list">{["calories", "protein", "carbohydrates", "fat", "fiber"].map((field) => <li key={field}><div>{text[field]}: {sample(data.nutrition.averages[field])}{data.nutrition.averages[field].partialDays ? ` · ${data.nutrition.averages[field].partialDays} ${text.partialDays}` : ""}</div></li>)}</ul>
        <h3>{text.lifestyle}</h3><ul className="health-list">{["sleepHours", "waterLiters", "steps", "workoutMinutes"].map((field) => <li key={field}><div>{text[field]}: {sample(data.shared[field])}</div></li>)}</ul>
      </>}
    </WidgetCard>
  </div>;
};

HealthAnalytics.propTypes = {
  tenantId: PropTypes.string.isRequired, timezone: PropTypes.string.isRequired, units: PropTypes.oneOf(["metric", "imperial"]).isRequired,
};
