import { useEffect, useRef, useState } from "react";
import i18next from "i18next";
import PropTypes from "prop-types";
import { api, getCsrfToken } from "../../services/api.js";
import { Button, MetricCard, SelectField, TextField, WidgetCard } from "../components/index.js";
import { useLife } from "../LifeProvider.jsx";
import { DEFAULT_TIME_ZONE, getDateKey } from "../overview/data/dates.js";
import { canonicalMeasurement, displayMeasurement, measurementLabel, measurementUnit } from "./units.js";
import { FitnessPage } from "./FitnessPage.jsx";
import { NutritionPage } from "./NutritionPage.jsx";
import { HealthAnalytics } from "./HealthAnalytics.jsx";
import "./HealthPage.css";

const words = {
  en: {
    title: "Health", intro: "Your personal measurements and daily wellbeing in this workspace.",
    overview: "Overview", body: "Body", goals: "Goals", fitness: "Fitness", nutrition: "Nutrition", analytics: "Analytics", lifestyle: "Lifestyle", settings: "Settings",
    loading: "Loading Health…", error: "Health data could not be loaded or saved. Please try again.",
    conflict: "This record changed in another session. Reload it before saving.",
    saved: "Saved.", reload: "Reload", latest: "Latest weight", previous: "Change from previous",
    noData: "Not recorded", bmi: "BMI", bmiNote: "BMI is not a diagnosis.", periodChange: "Change in selected period",
    profile: "Personal profile", timezone: "Time zone (IANA)", height: "Height (cm)",
    notes: "Notes", save: "Save", delete: "Delete", cancel: "Cancel", edit: "Edit",
    confirmDelete: "Delete this measurement?", profileDelete: "Delete your profile and its height history?",
    measurements: "Measurements", date: "Date", recordedAt: "Measurement time (device time zone)",
    newMeasurement: "New measurement", history: "History", noMeasurements: "No measurements recorded.",
    chart: "Measurement trend", chartEmpty: "Record at least two values to see a trend.", chartScope: "Chart shows the loaded history page.",
    firstPage: "Previous", nextPage: "Next", page: "Page", from: "From", to: "To",
    weightKg: "Weight (kg)", heightCm: "Height (cm)", waistCm: "Waist (cm)", hipsCm: "Hips (cm)",
    chestCm: "Chest (cm)", armCm: "Arm (cm)", thighCm: "Thigh (cm)", bodyFatPercent: "Body fat (%)",
    restingHeartRate: "Resting heart rate (bpm)",
    target: "Target", startDate: "Start date", targetDate: "Target date (optional)",
    metric: "Metric", addGoal: "Add goal", noGoals: "No personal goals.", archive: "Archive", complete: "Complete", restore: "Restore",
    workoutFrequency: "Workouts per week", progress: "Current value", delta: "Difference from target",
    shared: "Daily shared metrics", sharedHelp: "Changes also appear in Journal. Saving replaces the selected values.",
    sleepHours: "Sleep (hours)", waterLiters: "Water (liters)", steps: "Steps",
    waterMilliliters: "Water (milliliters)", waterUnit: "Water unit", liters: "Liters", milliliters: "Milliliters",
    workoutMinutes: "Activity (minutes)", energy: "Energy (1–10)", mood: "Mood",
    source: "Source", legacy: "Existing Journal data", journal: "Journal", health: "Health", workout: "Workout sessions",
    confirmReplace: "Replace values recorded in Journal, derived from workouts or from an unknown source?",
    targets: "Shared daily targets", targetsHelp: "These targets are shared with Journal. Leave blank for no target.",
    export: "Export personal Health data", exporting: "Exporting…", units: "Preferred units",
    metricUnits: "Metric", imperialUnits: "Imperial", metricStorage: "Canonical values are stored in kg and cm.",
    statuses: { active: "Active", completed: "Completed", archived: "Archived" },
    moods: { neutral: "Neutral", stressed: "Stressed", worried: "Worried", angry: "Angry", demotivated: "Demotivated", focused: "Focused", motivated: "Motivated", excited: "Excited", sick: "Sick", tired: "Tired", relaxed: "Relaxed" },
  },
  it: {
    title: "Salute", intro: "Le tue misurazioni personali e il benessere quotidiano in questo spazio.",
    overview: "Panoramica", body: "Corpo", goals: "Obiettivi", fitness: "Allenamenti", nutrition: "Alimentazione", analytics: "Analisi", lifestyle: "Stile di vita", settings: "Impostazioni",
    loading: "Caricamento Salute…", error: "Impossibile caricare o salvare i dati. Riprova.",
    conflict: "Questo elemento è cambiato in un'altra sessione. Ricaricalo prima di salvare.",
    saved: "Salvato.", reload: "Ricarica", latest: "Ultimo peso", previous: "Variazione precedente",
    noData: "Non registrato", bmi: "BMI", bmiNote: "Il BMI non è una diagnosi.", periodChange: "Variazione nel periodo selezionato",
    profile: "Profilo personale", timezone: "Fuso orario (IANA)", height: "Altezza (cm)",
    notes: "Note", save: "Salva", delete: "Elimina", cancel: "Annulla", edit: "Modifica",
    confirmDelete: "Eliminare questa misurazione?", profileDelete: "Eliminare il profilo e lo storico dell'altezza?",
    measurements: "Misurazioni", date: "Data", recordedAt: "Ora della misura (fuso del dispositivo)",
    newMeasurement: "Nuova misurazione", history: "Storico", noMeasurements: "Nessuna misurazione registrata.",
    chart: "Andamento delle misurazioni", chartEmpty: "Registra almeno due valori per vedere l'andamento.", chartScope: "Il grafico mostra la pagina di storico caricata.",
    firstPage: "Precedente", nextPage: "Successiva", page: "Pagina", from: "Dal", to: "Al",
    weightKg: "Peso (kg)", heightCm: "Altezza (cm)", waistCm: "Vita (cm)", hipsCm: "Fianchi (cm)",
    chestCm: "Torace (cm)", armCm: "Braccio (cm)", thighCm: "Coscia (cm)", bodyFatPercent: "Massa grassa (%)",
    restingHeartRate: "Frequenza cardiaca a riposo (bpm)",
    target: "Target", startDate: "Data iniziale", targetDate: "Data obiettivo (facoltativa)",
    metric: "Metrica", addGoal: "Aggiungi obiettivo", noGoals: "Nessun obiettivo personale.", archive: "Archivia", complete: "Completa", restore: "Ripristina",
    workoutFrequency: "Allenamenti settimanali", progress: "Valore attuale", delta: "Differenza dal target",
    shared: "Metriche giornaliere condivise", sharedHelp: "Le modifiche compaiono anche in Journal. Il salvataggio sostituisce i valori selezionati.",
    sleepHours: "Sonno (ore)", waterLiters: "Acqua (litri)", steps: "Passi",
    waterMilliliters: "Acqua (millilitri)", waterUnit: "Unità acqua", liters: "Litri", milliliters: "Millilitri",
    workoutMinutes: "Attività (minuti)", energy: "Energia (1–10)", mood: "Umore",
    source: "Fonte", legacy: "Dati Journal esistenti", journal: "Journal", health: "Salute", workout: "Sessioni di allenamento",
    confirmReplace: "Sostituire valori inseriti in Journal, derivati dagli allenamenti o provenienti da fonte sconosciuta?",
    targets: "Obiettivi giornalieri condivisi", targetsHelp: "Questi obiettivi sono condivisi con Journal. Lascia vuoto per disattivarli.",
    export: "Esporta i dati personali Salute", exporting: "Esportazione…", units: "Unità preferite",
    metricUnits: "Metriche", imperialUnits: "Imperiali", metricStorage: "I valori canonici sono salvati in kg e cm.",
    statuses: { active: "Attivo", completed: "Completato", archived: "Archiviato" },
    moods: { neutral: "Neutro", stressed: "Stressato", worried: "Preoccupato", angry: "Arrabbiato", demotivated: "Demotivato", focused: "Concentrato", motivated: "Motivato", excited: "Entusiasta", sick: "Malato", tired: "Stanco", relaxed: "Rilassato" },
  },
};

const bodyFields = ["weightKg", "heightCm", "waistCm", "hipsCm", "chestCm", "armCm", "thighCm", "bodyFatPercent", "restingHeartRate"];
const sharedFields = ["sleepHours", "waterLiters", "steps", "workoutMinutes", "energy"];
const targetFields = ["sleepHours", "waterLiters", "steps", "workoutMinutes"];
const goalFields = ["weightKg", "waistCm", "hipsCm", "chestCm", "armCm", "thighCm", "bodyFatPercent", "workoutFrequency"];
const numberOrNull = (value) => value === "" || value == null ? null : Number(value);
const toLocalInput = (date) => {
  const value = new Date(date);
  return new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
};
const emptyMeasurement = (timezone = DEFAULT_TIME_ZONE) => ({
  date: getDateKey(new Date(), timezone),
  recordedAt: toLocalInput(new Date()),
  notes: "",
  ...Object.fromEntries(bodyFields.map((field) => [field, ""])),
});

const BodyChart = ({ items, text, units, field }) => {
  const points = items.filter((item) => item[field] !== null).slice().reverse();
  if (points.length < 2) return <p>{text.chartEmpty}</p>;
  const values = points.map((item) => displayMeasurement(item[field], field, units));
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const line = values.map((value, index) =>
    `${20 + index * 460 / (values.length - 1)},${120 - (value - min) * 100 / span}`).join(" ");
  return (
    <figure className="health-chart">
      <svg viewBox="0 0 500 140" role="img" aria-label={text.chart}>
        <polyline fill="none" points={line} stroke="currentColor" strokeWidth="3" />
      </svg>
      <figcaption>{points.map((item) => `${item.date}: ${displayMeasurement(item[field], field, units)}`).join(" · ")}</figcaption>
    </figure>
  );
};
BodyChart.propTypes = {
  items: PropTypes.arrayOf(PropTypes.shape({
    date: PropTypes.string.isRequired,
    weightKg: PropTypes.number,
  })).isRequired,
  text: PropTypes.shape({
    chart: PropTypes.string.isRequired,
    chartEmpty: PropTypes.string.isRequired,
  }).isRequired,
  units: PropTypes.oneOf(["metric", "imperial"]).isRequired,
  field: PropTypes.oneOf(bodyFields).isRequired,
};

export const HealthPage = () => {
  const { selectedTenantId } = useLife();
  const text = i18next.language?.startsWith("it") ? words.it : words.en;
  const [view, setView] = useState("overview");
  const [chartField, setChartField] = useState("weightKg");
  const [date, setDate] = useState(() => getDateKey(new Date(), DEFAULT_TIME_ZONE));
  const [page, setPage] = useState(1);
  const [goalPage, setGoalPage] = useState(1);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reload, setReload] = useState(0);
  const [data, setData] = useState(null);
  const [profile, setProfile] = useState(null);
  const [measurement, setMeasurement] = useState(emptyMeasurement);
  const [editing, setEditing] = useState(null);
  const [editingGoal, setEditingGoal] = useState(null);
  const [goal, setGoal] = useState({ metric: "weightKg", target: "", startDate: date, targetDate: "" });
  const [daily, setDaily] = useState(null);
  const [waterUnit, setWaterUnit] = useState("liters");
  const [targets, setTargets] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const active = useRef(true);
  const pending = useRef(new Map());
  const keys = useRef(new Map());
  const dateInitialized = useRef(false);
  const dateManuallySelected = useRef(false);

  useEffect(() => {
    active.current = true;
    const operations = pending.current;
    return () => {
      active.current = false;
      for (const controller of operations.values()) controller.abort();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setLoading(true);
    const params = { tenantId: selectedTenantId };
    Promise.all([
      api.get("/life/v1/health/profile", { params, signal: controller.signal }),
      api.get("/life/v1/health/measurements", { params: { ...params, page, ...(from ? { from } : {}), ...(to ? { to } : {}) }, signal: controller.signal }),
      api.get("/life/v1/health/body-summary", { params: { ...params, ...(from ? { from } : {}), ...(to ? { to } : {}) }, signal: controller.signal }),
      api.get("/life/v1/health/goals", { params: { ...params, page: goalPage, limit: 30 }, signal: controller.signal }),
      api.get(`/life/v1/health/metrics/${date}`, { params, signal: controller.signal }),
      api.get("/life/v1/health/targets", { params, signal: controller.signal }),
    ]).then(([profileResponse, measurementsResponse, summaryResponse, goalsResponse, dailyResponse, targetsResponse]) => {
      if (controller.signal.aborted) return;
      if (!dateInitialized.current) {
        dateInitialized.current = true;
        const today = getDateKey(new Date(), profileResponse.data.timezone);
        if (!dateManuallySelected.current && today !== date) {
          setGoal((current) => current.startDate === date ? { ...current, startDate: today } : current);
          setMeasurement((current) => current.date === date ? { ...current, date: today } : current);
          setDate(today);
          return;
        }
      }
      setData({ profile: profileResponse.data, measurements: measurementsResponse.data, summary: summaryResponse.data, goals: goalsResponse.data, daily: dailyResponse.data });
      setProfile({
        ...profileResponse.data,
        heightCm: displayMeasurement(profileResponse.data.heightCm, "heightCm", profileResponse.data.units),
      });
      setDaily(dailyResponse.data);
      setTargets(targetsResponse.data);
      setLoading(false);
    }).catch(() => {
      if (!controller.signal.aborted) { setError("load"); setLoading(false); }
    });
    return () => controller.abort();
  }, [selectedTenantId, date, page, goalPage, from, to, reload]);

  const mutate = async (method, path, body, idempotent = false) => {
    const controller = new AbortController();
    const slot = `${method}:${path}:${JSON.stringify(body)}`;
    if (pending.current.has(slot)) return null;
    const key = keys.current.get(slot) ?? crypto.randomUUID();
    if (idempotent) keys.current.set(slot, key);
    pending.current.set(slot, controller);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await getCsrfToken();
      const { data: result } = await api.request({
        method, url: `/life/v1/health${path}`, data: body,
        params: { tenantId: selectedTenantId }, signal: controller.signal,
        ...(idempotent ? { headers: { "Idempotency-Key": key } } : {}),
      });
      keys.current.delete(slot);
      if (active.current) {
        setMessage(text.saved);
        setReload((value) => value + 1);
      }
      return result;
    } catch (failure) {
      if (active.current && !controller.signal.aborted) {
        setError(failure.response?.status === 409 ? "conflict" : "save");
      }
      return null;
    } finally {
      pending.current.delete(slot);
      if (active.current) setBusy(pending.current.size > 0);
    }
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    const result = await mutate("patch", "/profile", {
      version: profile.version, timezone: profile.timezone, units: profile.units,
      heightCm: canonicalMeasurement(profile.heightCm, "heightCm", profile.units, data.profile.heightCm), notes: profile.notes,
    });
    if (result && result.timezone !== data.profile.timezone) dateInitialized.current = false;
    if (result && result.units !== data.profile.units) {
      setMeasurement((current) => ({
        ...current,
        ...Object.fromEntries(bodyFields.map((field) => [
          field,
          displayMeasurement(
            canonicalMeasurement(current[field], field, data.profile.units, editing?.[field]),
            field, result.units,
          ),
        ])),
      }));
      setGoal((current) => ({
        ...current,
        target: displayMeasurement(
          canonicalMeasurement(current.target, current.metric, data.profile.units, editingGoal?.target),
          current.metric, result.units,
        ),
      }));
    }
  };
  const saveMeasurement = async (event) => {
    event.preventDefault();
    const body = {
      date: measurement.date, recordedAt: new Date(measurement.recordedAt).toISOString(),
      notes: measurement.notes,
      ...Object.fromEntries(bodyFields.map((field) => [
        field, canonicalMeasurement(measurement[field], field, data.profile.units, editing?.[field]),
      ])),
    };
    const result = await mutate(editing ? "patch" : "post",
      editing ? `/measurements/${editing.id}` : "/measurements",
      editing ? { ...body, version: editing.version } : body, !editing);
    if (result) { setEditing(null); setMeasurement(emptyMeasurement(data.profile.timezone)); setPage(1); }
  };
  const editMeasurement = (item) => {
    setEditing(item);
    setMeasurement({
      date: item.date, recordedAt: toLocalInput(item.recordedAt), notes: item.notes,
      ...Object.fromEntries(bodyFields.map((field) => [
        field, displayMeasurement(item[field], field, data.profile.units),
      ])),
    });
    setView("body");
  };
  const saveGoal = async (event) => {
    event.preventDefault();
    const body = {
      ...goal,
      target: canonicalMeasurement(goal.target, goal.metric, data.profile.units, editingGoal?.target),
      targetDate: goal.targetDate || null,
    };
    const result = await mutate(editingGoal ? "patch" : "post",
      editingGoal ? `/goals/${editingGoal.id}` : "/goals",
      editingGoal ? { ...body, version: editingGoal.version } : body, !editingGoal);
    if (result) {
      setEditingGoal(null);
      setGoal({ metric: "weightKg", target: "", startDate: date, targetDate: "" });
      setGoalPage(1);
    }
  };
  const saveDaily = async (event) => {
    event.preventDefault();
    const wellbeing = Object.fromEntries(sharedFields.map((field) => [field, numberOrNull(daily.wellbeing[field])]));
    const replacing = sharedFields.some((field) => ["journal", "legacy", "workout"].includes(data.daily.provenance[field]?.source) &&
      wellbeing[field] !== data.daily.wellbeing[field]) ||
      (["journal", "legacy"].includes(data.daily.provenance.mood?.source) &&
        JSON.stringify(daily.mood) !== JSON.stringify(data.daily.mood));
    if (replacing && !window.confirm(text.confirmReplace)) return;
    await mutate("patch", `/metrics/${date}`, {
      version: daily.version, wellbeing, mood: daily.mood, confirmReplace: replacing,
    }, true);
  };
  const saveTargets = async (event) => {
    event.preventDefault();
    await mutate("patch", "/targets", {
      version: targets.version,
      targets: Object.fromEntries(targetFields.map((field) => [field, numberOrNull(targets.targets[field])])),
    });
  };

  const exportData = async () => {
    const controller = new AbortController();
    const slot = "export";
    if (pending.current.has(slot)) return;
    pending.current.set(slot, controller);
    setBusy(true);
    setError("");
    try {
      const params = { tenantId: selectedTenantId };
      const { data: profileData } = await api.get("/life/v1/health/export", {
        params: { ...params, section: "profile" }, signal: controller.signal,
      });
      const result = { ...profileData };
      const { data: nutritionTargets } = await api.get("/life/v1/health/export", {
        params: { ...params, section: "nutrition-targets" }, signal: controller.signal,
      });
      result["nutrition-targets"] = nutritionTargets;
      for (const section of ["measurements", "goals", "metrics", "fitness-exercises", "fitness-templates", "fitness-sessions", "nutrition-foods", "nutrition-recipes", "nutrition-meals"]) {
        result[section] = [];
        let nextPage = 1;
        let hasMore = true;
        while (hasMore && nextPage <= 10000) {
          const { data: part } = await api.get("/life/v1/health/export", {
            params: { ...params, section, page: nextPage, limit: 100 }, signal: controller.signal,
          });
          result[section].push(...part.items);
          hasMore = part.hasMore;
          nextPage += 1;
        }
        if (hasMore) throw new Error("Export exceeds the page limit.");
      }
      if (!active.current || controller.signal.aborted) return;
      const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "life-health-export.json";
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      if (active.current && !controller.signal.aborted) setError("save");
    } finally {
      pending.current.delete(slot);
      if (active.current) setBusy(pending.current.size > 0);
    }
  };

  if (loading) return <p className="life-notice" role="status">{text.loading}</p>;
  if (error === "load" || !data || !profile || !daily || !targets) {
    return <p className="life-notice" role="alert">{text.error} <Button variant="ghost" onClick={() => setReload((value) => value + 1)}>{text.reload}</Button></p>;
  }
  const updateBody = (field, value) => setMeasurement((current) => ({ ...current, [field]: value }));
  const weight = data.summary.metrics.weightKg;
  const latestBmi = data.summary.latestBmi;
  const units = data.profile.units;
  const bodyLabel = (field) => measurementLabel(text[field], units);
  const display = (value, field) => value == null ? text.noData : displayMeasurement(value, field, units);
  return (
    <section className="life-page health-page">
      <header className="life-page-heading"><div><h1>{text.title}</h1><p>{text.intro}</p></div></header>
      <nav className="health-tabs" aria-label={text.title}>
        {["overview", "body", "goals", "fitness", "nutrition", "analytics", "lifestyle", "settings"].map((item) =>
          <Button key={item} variant={view === item ? "primary" : "secondary"} onClick={() => { if (view === "fitness" && item !== "fitness") setReload((value) => value + 1); setView(item); }}>{text[item]}</Button>)}
      </nav>
      {error && <p className="life-notice" role="alert">{error === "conflict" ? text.conflict : text.error} <Button variant="ghost" onClick={() => setReload((value) => value + 1)}>{text.reload}</Button></p>}
      {message && <p className="life-notice" role="status">{message}</p>}
      {view === "overview" && <>
        <div className="health-grid">
          <MetricCard module="health" label={text.latest} value={weight.latest === null ? text.noData : `${display(weight.latest, "weightKg")} ${measurementUnit("kg", units)}`} delta={weight.changeFromPrevious === null ? undefined : `${text.previous}: ${display(weight.changeFromPrevious, "weightKg")} ${measurementUnit("kg", units)}`} />
          <MetricCard module="health" label={text.bmi} value={latestBmi ?? text.noData} delta={text.bmiNote} />
        </div>
        <WidgetCard module="health" title={text.chart} description={text.chartScope}>
          <SelectField label={text.metric} options={bodyFields.map((field) => ({ value: field, label: bodyLabel(field) }))} value={chartField} onChange={(event) => setChartField(event.target.value)} />
          <p>{text.previous}: {display(data.summary.metrics[chartField].changeFromPrevious, chartField)} · {text.periodChange}: {display(data.summary.metrics[chartField].changeInPeriod, chartField)}</p>
          <BodyChart items={data.measurements.items} text={text} units={units} field={chartField} />
        </WidgetCard>
        <HealthAnalytics key={selectedTenantId} tenantId={selectedTenantId} timezone={data.profile.timezone} units={data.profile.units} />
      </>}
      {view === "body" && <>
        <WidgetCard module="health" title={editing ? text.edit : text.newMeasurement}>
          <form className="health-form" onSubmit={saveMeasurement}>
            <TextField type="date" label={text.date} value={measurement.date} onChange={(event) => updateBody("date", event.target.value)} required />
            <TextField type="datetime-local" step="1" label={text.recordedAt} value={measurement.recordedAt} onChange={(event) => updateBody("recordedAt", event.target.value)} required />
            {bodyFields.map((field) => <TextField key={field} type="number" step={field === "restingHeartRate" ? "1" : "0.01"} label={bodyLabel(field)} value={measurement[field]} onChange={(event) => updateBody(field, event.target.value)} />)}
            <TextField label={text.notes} value={measurement.notes} maxLength={5000} onChange={(event) => updateBody("notes", event.target.value)} />
            <div className="health-actions"><Button type="submit" disabled={busy}>{text.save}</Button>{editing && <Button variant="secondary" onClick={() => { setEditing(null); setMeasurement(emptyMeasurement(data.profile.timezone)); }}>{text.cancel}</Button>}</div>
          </form>
        </WidgetCard>
        <WidgetCard module="health" title={text.history}>
          <div className="health-form">
            <TextField type="date" label={text.from} value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} />
            <TextField type="date" label={text.to} value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} />
          </div>
          {data.measurements.items.length === 0 ? <p>{text.noMeasurements}</p> : <ul className="health-list">{data.measurements.items.map((item) =>
            <li key={item.id}><div><strong>{item.date}</strong>{" "}{bodyFields.filter((field) => item[field] !== null).map((field) => `${bodyLabel(field)}: ${display(item[field], field)}`).join(" · ")}</div>
              <div className="health-actions"><Button variant="secondary" onClick={() => editMeasurement(item)}>{text.edit}</Button><Button variant="ghost" disabled={busy} onClick={() => { if (window.confirm(text.confirmDelete)) mutate("delete", `/measurements/${item.id}`, { version: item.version }); }}>{text.delete}</Button></div></li>)}</ul>}
          <div className="health-actions"><Button variant="secondary" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>{text.firstPage}</Button><span>{text.page} {page}</span><Button variant="secondary" disabled={!data.measurements.hasMore} onClick={() => setPage((value) => value + 1)}>{text.nextPage}</Button></div>
        </WidgetCard>
      </>}
      {view === "goals" && <WidgetCard module="health" title={text.goals}>
        <form className="health-form" onSubmit={saveGoal}>
          <SelectField label={text.metric} options={goalFields.map((field) => ({ value: field, label: bodyLabel(field) }))} value={goal.metric} onChange={(event) => setGoal({ ...goal, metric: event.target.value, target: "" })} />
          <TextField label={text.target} type="number" step="0.01" value={goal.target} onChange={(event) => setGoal({ ...goal, target: event.target.value })} required />
          <TextField label={text.startDate} type="date" value={goal.startDate} onChange={(event) => setGoal({ ...goal, startDate: event.target.value })} required />
          <TextField label={text.targetDate} type="date" value={goal.targetDate} onChange={(event) => setGoal({ ...goal, targetDate: event.target.value })} />
          <div className="health-actions"><Button type="submit" disabled={busy}>{editingGoal ? text.save : text.addGoal}</Button>{editingGoal && <Button variant="secondary" onClick={() => { setEditingGoal(null); setGoal({ metric: "weightKg", target: "", startDate: date, targetDate: "" }); }}>{text.cancel}</Button>}</div>
        </form>
        {data.goals.items.length === 0 ? <p>{text.noGoals}</p> : <ul className="health-list">{data.goals.items.map((item) =>
          <li key={item.id}><div><strong>{bodyLabel(item.metric)}</strong>: {display(item.target, item.metric)} {measurementUnit(item.unit, units)} · {text.statuses[item.status]}<br />{text.progress}: {display(item.progress.current, item.metric)} · {text.delta}: {display(item.progress.difference, item.metric)}</div>
            <div className="health-actions"><Button variant="secondary" disabled={busy} onClick={() => { setEditingGoal(item); setGoal({ metric: item.metric, target: displayMeasurement(item.target, item.metric, units), startDate: item.startDate, targetDate: item.targetDate ?? "" }); }}>{text.edit}</Button>
              <Button variant="secondary" disabled={busy} onClick={() => mutate("patch", `/goals/${item.id}`, { version: item.version, status: item.status === "active" ? "completed" : "active" })}>{item.status === "active" ? text.complete : text.restore}</Button>
              {item.status !== "archived" && <Button variant="secondary" disabled={busy} onClick={() => mutate("patch", `/goals/${item.id}`, { version: item.version, status: "archived" })}>{text.archive}</Button>}</div></li>)}</ul>}
        <div className="health-actions"><Button variant="secondary" disabled={goalPage === 1} onClick={() => setGoalPage((value) => value - 1)}>{text.firstPage}</Button><span>{text.page} {goalPage}</span><Button variant="secondary" disabled={!data.goals.hasMore} onClick={() => setGoalPage((value) => value + 1)}>{text.nextPage}</Button></div>
      </WidgetCard>}
      {view === "fitness" && <FitnessPage key={selectedTenantId} tenantId={selectedTenantId} timezone={data.profile.timezone} />}
      {view === "nutrition" && <NutritionPage key={selectedTenantId} tenantId={selectedTenantId} timezone={data.profile.timezone} />}
      {view === "analytics" && <HealthAnalytics key={selectedTenantId} tenantId={selectedTenantId} timezone={data.profile.timezone} units={data.profile.units} />}
      {view === "lifestyle" && <WidgetCard module="health" title={text.shared} description={text.sharedHelp}>
        <TextField type="date" label={text.date} value={date} onChange={(event) => { dateManuallySelected.current = true; setDate(event.target.value); }} />
        <form className="health-form" onSubmit={saveDaily}>
          <SelectField label={text.waterUnit} value={waterUnit} options={[{ value: "liters", label: text.liters }, { value: "milliliters", label: text.milliliters }]} onChange={(event) => setWaterUnit(event.target.value)} />
          {sharedFields.map((field) => {
            const isMilliliters = field === "waterLiters" && waterUnit === "milliliters";
            const value = daily.wellbeing[field];
            const display = isMilliliters && value !== "" && value != null ? Math.round(Number(value) * 1000 * 1000) / 1000 : value ?? "";
            return <TextField key={field} type="number" step={isMilliliters || ["steps", "workoutMinutes", "energy"].includes(field) ? "1" : field === "waterLiters" ? "0.001" : "0.01"} label={isMilliliters ? text.waterMilliliters : text[field]} helperText={daily.provenance[field] ? `${text.source}: ${text[daily.provenance[field].source]}` : undefined} value={display} onChange={(event) => setDaily({ ...daily, wellbeing: { ...daily.wellbeing, [field]: isMilliliters && event.target.value !== "" ? Number(event.target.value) / 1000 : event.target.value } })} />;
          })}
          <fieldset><legend>{text.mood}</legend>{Object.entries(text.moods).map(([mood, label]) => <label key={mood} className="health-mood"><input type="checkbox" checked={daily.mood.includes(mood)} onChange={(event) => setDaily({ ...daily, mood: event.target.checked ? [...daily.mood, mood] : daily.mood.filter((value) => value !== mood) })} /> {label}</label>)}</fieldset>
          <Button type="submit" disabled={busy}>{text.save}</Button>
        </form>
      </WidgetCard>}
      {view === "settings" && <>
        <WidgetCard module="health" title={text.profile}>
          <form className="health-form" onSubmit={saveProfile}>
            <TextField label={text.timezone} value={profile.timezone} onChange={(event) => setProfile({ ...profile, timezone: event.target.value })} required />
            <SelectField label={text.units} options={[{ value: "metric", label: text.metricUnits }, { value: "imperial", label: text.imperialUnits }]} value={profile.units} onChange={(event) => {
              const nextUnits = event.target.value;
              const value = canonicalMeasurement(profile.heightCm, "heightCm", profile.units, data.profile.heightCm);
              setProfile({ ...profile, units: nextUnits, heightCm: displayMeasurement(value, "heightCm", nextUnits) });
            }} helperText={text.metricStorage} />
            <TextField label={measurementLabel(text.height, profile.units)} type="number" step="0.01" value={profile.heightCm ?? ""} onChange={(event) => setProfile({ ...profile, heightCm: event.target.value })} />
            <TextField label={text.notes} value={profile.notes} maxLength={5000} onChange={(event) => setProfile({ ...profile, notes: event.target.value })} />
            <div className="health-actions"><Button type="submit" disabled={busy}>{text.save}</Button>{profile.version > 0 && <Button variant="ghost" disabled={busy} onClick={() => { if (window.confirm(text.profileDelete)) mutate("delete", "/profile", { version: profile.version, confirm: "delete-profile" }); }}>{text.delete}</Button>}</div>
          </form>
        </WidgetCard>
        <WidgetCard module="health" title={text.targets} description={text.targetsHelp}>
          <form className="health-form" onSubmit={saveTargets}>
            {targetFields.map((field) => <TextField key={field} type="number" step={["steps", "workoutMinutes"].includes(field) ? "1" : "0.01"} label={text[field]} value={targets.targets[field] ?? ""} onChange={(event) => setTargets({ ...targets, targets: { ...targets.targets, [field]: event.target.value } })} />)}
            <Button type="submit" disabled={busy}>{text.save}</Button>
          </form>
        </WidgetCard>
        <WidgetCard module="health" title={text.export}><Button disabled={busy} onClick={exportData}>{busy ? text.exporting : text.export}</Button></WidgetCard>
      </>}
    </section>
  );
};
