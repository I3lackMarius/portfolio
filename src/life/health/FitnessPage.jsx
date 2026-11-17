import { useEffect, useRef, useState } from "react";
import i18next from "i18next";
import PropTypes from "prop-types";
import { api, getCsrfToken } from "../../services/api.js";
import { Button, SelectField, TextField, WidgetCard } from "../components/index.js";
import { getDateKey } from "../overview/data/dates.js";

const translations = {
  en: {
    exercises: "Exercises", templates: "Workout plans", sessions: "Workout sessions", progress: "Progress",
    newExercise: "New exercise", editExercise: "Edit exercise", name: "Name", type: "Type", muscle: "Primary muscle",
    secondary: "Secondary muscles (comma-separated)", equipment: "Equipment", description: "Description", technique: "Technical notes",
    strength: "Strength", cardio: "Cardio", mobility: "Mobility", bodyweight: "Bodyweight", other: "Other",
    active: "Active", archived: "Archived", save: "Save", cancel: "Cancel", edit: "Edit", archive: "Archive", details: "Details",
    restore: "Restore", duplicate: "Duplicate", copyName: "Name of the copied plan", noItems: "Nothing recorded yet.",
    system: "System", personal: "Personal", newPlan: "New plan", editPlan: "Edit plan", objective: "Objective",
    duration: "Actual duration (minutes)", plannedDuration: "Planned duration (minutes)", day: "Planned weekday (0 = Sunday)",
    addExercise: "Add exercise", chooseExercise: "Choose an exercise", plannedSets: "Planned sets", plannedReps: "Planned reps",
    plannedWeight: "Planned weight (kg)", rest: "Rest (seconds)", remove: "Remove", up: "Move up", down: "Move down",
    date: "Date", timezone: "Time zone", plan: "Plan (optional)", noPlan: "No plan", createSession: "Create session",
    history: "Session history", open: "Open", delete: "Delete", deleteConfirm: "Delete this workout session?",
    status: "Status", planned: "Planned", in_progress: "In progress", completed: "Completed", cancelled: "Cancelled",
    started: "Start (device time zone)", ended: "End (device time zone)", notes: "Notes", rpe: "RPE",
    saveSession: "Save session", addSet: "Add set", set: "Set", warmup: "Warm-up", work: "Work",
    done: "Completed", reps: "Repetitions", weight: "Weight", unit: "Weight unit", seconds: "Duration (seconds)",
    distance: "Distance (meters)", rir: "RIR", activity: "Cardio activity", averageHeart: "Average heart rate",
    maxHeart: "Maximum heart rate", calories: "Calories", calorieSource: "Calorie source", declared: "Declared",
    estimated: "Estimated", noCalories: "No calories recorded", noCardio: "Remove cardio", addCardio: "Add cardio",
    from: "From", to: "To", completedSessions: "Completed sessions", minutes: "Workout session minutes", average: "Average duration",
    volume: "Volume (kg × reps)", maxWeight: "Maximum weight (kg)", partial: "Partial data", previous: "Previous",
    next: "Next", page: "Page", loading: "Loading workouts…", error: "Could not load or save workouts. Try again.",
    conflict: "This record changed elsewhere. Reload before saving.", saved: "Saved.", reload: "Reload",
    journalHelp: "Workout durations are shared with Journal only after your confirmation; later workout corrections update the derived total.",
    reconcile: "Share daily workout total", reconcileUnavailable: "A complete whole-minute total is required to share this day.",
    reconcilePrompt: "Replace the daily activity value with the total from completed workout sessions?",
    existingActivity: "Current daily activity", proposedActivity: "Workout total",
    missing: "Not recorded", speed: "Average speed (km/h)", pace: "Pace (seconds/km)", lastSaved: "Last saved values",
  },
  it: {
    exercises: "Esercizi", templates: "Schede", sessions: "Allenamenti", progress: "Progressi",
    newExercise: "Nuovo esercizio", editExercise: "Modifica esercizio", name: "Nome", type: "Tipo", muscle: "Muscolo principale",
    secondary: "Muscoli secondari (separati da virgola)", equipment: "Attrezzatura", description: "Descrizione", technique: "Note tecniche",
    strength: "Forza", cardio: "Cardio", mobility: "Mobilità", bodyweight: "Corpo libero", other: "Altro",
    active: "Attivo", archived: "Archiviato", save: "Salva", cancel: "Annulla", edit: "Modifica", archive: "Archivia", details: "Dettagli",
    restore: "Ripristina", duplicate: "Duplica", copyName: "Nome della scheda duplicata", noItems: "Nessun elemento registrato.",
    system: "Sistema", personal: "Personale", newPlan: "Nuova scheda", editPlan: "Modifica scheda", objective: "Obiettivo",
    duration: "Durata effettiva (minuti)", plannedDuration: "Durata prevista (minuti)", day: "Giorno previsto (0 = domenica)",
    addExercise: "Aggiungi esercizio", chooseExercise: "Scegli un esercizio", plannedSets: "Serie previste", plannedReps: "Ripetizioni previste",
    plannedWeight: "Carico previsto (kg)", rest: "Recupero (secondi)", remove: "Rimuovi", up: "Sposta su", down: "Sposta giù",
    date: "Data", timezone: "Fuso orario", plan: "Scheda (facoltativa)", noPlan: "Nessuna scheda", createSession: "Crea sessione",
    history: "Storico sessioni", open: "Apri", delete: "Elimina", deleteConfirm: "Eliminare questa sessione?",
    status: "Stato", planned: "Pianificata", in_progress: "In corso", completed: "Completata", cancelled: "Annullata",
    started: "Inizio (fuso del dispositivo)", ended: "Fine (fuso del dispositivo)", notes: "Note", rpe: "RPE",
    saveSession: "Salva sessione", addSet: "Aggiungi serie", set: "Serie", warmup: "Riscaldamento", work: "Lavoro",
    done: "Completata", reps: "Ripetizioni", weight: "Carico", unit: "Unità carico", seconds: "Durata (secondi)",
    distance: "Distanza (metri)", rir: "RIR", activity: "Attività cardio", averageHeart: "Frequenza cardiaca media",
    maxHeart: "Frequenza cardiaca massima", calories: "Calorie", calorieSource: "Fonte calorie", declared: "Dichiarate",
    estimated: "Stimate", noCalories: "Calorie non registrate", noCardio: "Rimuovi cardio", addCardio: "Aggiungi cardio",
    from: "Dal", to: "Al", completedSessions: "Sessioni completate", minutes: "Minuti delle sessioni", average: "Durata media",
    volume: "Volume (kg × ripetizioni)", maxWeight: "Carico massimo (kg)", partial: "Dati parziali", previous: "Precedente",
    next: "Successiva", page: "Pagina", loading: "Caricamento allenamenti…", error: "Impossibile caricare o salvare. Riprova.",
    conflict: "L'elemento è cambiato altrove. Ricarica prima di salvare.", saved: "Salvato.", reload: "Ricarica",
    journalHelp: "Le durate sono condivise con Journal solo dopo la tua conferma; le correzioni aggiornano il totale derivato.",
    reconcile: "Condividi il totale giornaliero", reconcileUnavailable: "Per condividere serve un totale completo in minuti interi.",
    reconcilePrompt: "Sostituire il valore giornaliero con il totale delle sessioni completate?",
    existingActivity: "Attività giornaliera attuale", proposedActivity: "Totale allenamenti",
    missing: "Non registrato", speed: "Velocità media (km/h)", pace: "Passo (secondi/km)", lastSaved: "Ultimi valori salvati",
  },
};

const numberOrNull = (value) => value === "" || value == null ? null : Number(value);
const emptyExercise = () => ({ name: "", type: "strength", primaryMuscle: "", secondaryMuscles: "", equipment: "", description: "", technicalNotes: "" });
const emptyPlan = () => ({ name: "", description: "", objective: "", durationMinutes: "", plannedDay: "", exercises: [] });
const emptySet = () => ({ kind: "work", completed: false, reps: "", weight: "", unit: "kg", durationSeconds: "", distanceMeters: "", rpe: "", rir: "", notes: "" });
const emptyCardio = () => ({ activity: "", durationSeconds: "", distanceMeters: "", averageHeartRate: "", maxHeartRate: "", calories: "", calorieSource: "", notes: "" });
const inputDateTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
};
const optionalDateTime = (value) => value ? new Date(value).toISOString() : null;
const choices = (values, text) => values.map((value) => ({ value, label: text[value] }));
const numberFields = ["reps", "weight", "durationSeconds", "distanceMeters", "rpe", "rir"];
const cardioNumberFields = ["durationSeconds", "distanceMeters", "averageHeartRate", "maxHeartRate", "calories"];

export const FitnessPage = ({ tenantId, timezone }) => {
  const text = i18next.language?.startsWith("it") ? translations.it : translations.en;
  const [section, setSection] = useState("exercises");
  const [page, setPage] = useState({ exercises: 1, templates: 1, sessions: 1 });
  const [reload, setReload] = useState(0);
  const [data, setData] = useState(null);
  const [exercise, setExercise] = useState(emptyExercise);
  const [editingExercise, setEditingExercise] = useState(null);
  const [plan, setPlan] = useState(emptyPlan);
  const [editingPlan, setEditingPlan] = useState(null);
  const [newSession, setNewSession] = useState({ date: getDateKey(new Date(), timezone), timezone, type: "strength", templateId: "" });
  const [session, setSession] = useState(null);
  const [selectedExercise, setSelectedExercise] = useState("");
  const [range, setRange] = useState(() => {
    const now = new Date();
    return { from: getDateKey(new Date(now.getTime() - 90 * 86400000), timezone), to: getDateKey(now, timezone) };
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const active = useRef(true);
  const requests = useRef(new Set());
  const keys = useRef(new Map());

  useEffect(() => {
    active.current = true;
    const operations = requests.current;
    return () => { active.current = false; operations.forEach((controller) => controller.abort()); };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = { tenantId, limit: 30 };
    setError("");
    Promise.all([
      api.get("/life/v1/health/fitness/exercises", { params: { ...params, page: page.exercises }, signal: controller.signal }),
      api.get("/life/v1/health/fitness/templates", { params: { ...params, page: page.templates }, signal: controller.signal }),
      api.get("/life/v1/health/fitness/sessions", { params: { ...params, page: page.sessions }, signal: controller.signal }),
      api.get("/life/v1/health/fitness/progression", { params: { tenantId, ...range }, signal: controller.signal }),
    ]).then(([exercises, templates, sessions, progress]) => {
      if (!controller.signal.aborted) setData({ exercises: exercises.data, templates: templates.data, sessions: sessions.data, progress: progress.data });
    }).catch(() => { if (!controller.signal.aborted) setError("load"); });
    return () => controller.abort();
  }, [tenantId, page, range, reload]);

  const mutate = async (method, path, body, idempotent = false) => {
    const controller = new AbortController();
    const slot = `${method}:${path}:${JSON.stringify(body)}`;
    if (busy) return null;
    const key = keys.current.get(slot) ?? crypto.randomUUID();
    if (idempotent) keys.current.set(slot, key);
    requests.current.add(controller);
    setBusy(true); setError(""); setMessage("");
    try {
      await getCsrfToken();
      const { data: result } = await api.request({
        method, url: `/life/v1/health/fitness${path}`, data: body, params: { tenantId },
        signal: controller.signal, ...(idempotent ? { headers: { "Idempotency-Key": key } } : {}),
      });
      keys.current.delete(slot);
      if (active.current) { setMessage(text.saved); setReload((value) => value + 1); }
      return result;
    } catch (failure) {
      if (active.current && !controller.signal.aborted) setError(failure.response?.status === 409 ? "conflict" : "save");
      return null;
    } finally {
      requests.current.delete(controller);
      if (active.current) setBusy(false);
    }
  };

  const saveExercise = async (event) => {
    event.preventDefault();
    const body = { ...exercise, secondaryMuscles: exercise.secondaryMuscles.split(",").map((item) => item.trim()).filter(Boolean) };
    const result = await mutate(editingExercise ? "patch" : "post",
      editingExercise ? `/exercises/${editingExercise.id}` : "/exercises",
      editingExercise ? { ...body, version: editingExercise.version } : body, !editingExercise);
    if (result) { setExercise(emptyExercise()); setEditingExercise(null); }
  };
  const savePlan = async (event) => {
    event.preventDefault();
    const body = { ...plan, durationMinutes: numberOrNull(plan.durationMinutes), plannedDay: numberOrNull(plan.plannedDay),
      exercises: plan.exercises.map((item) => ({ exerciseId: item.exerciseId,
        ...Object.fromEntries(["sets", "reps", "weightKg", "restSeconds", "durationMinutes"].map((field) => [field, numberOrNull(item[field])])),
      })) };
    const result = await mutate(editingPlan ? "patch" : "post",
      editingPlan ? `/templates/${editingPlan.id}` : "/templates",
      editingPlan ? { ...body, version: editingPlan.version } : body, !editingPlan);
    if (result) { setPlan(emptyPlan()); setEditingPlan(null); }
  };
  const saveSession = async (event) => {
    event.preventDefault();
    const body = {
      version: session.version, date: session.date, timezone: session.timezone, type: session.type, status: session.status,
      startedAt: optionalDateTime(session.startedAt), endedAt: optionalDateTime(session.endedAt),
      durationMinutes: numberOrNull(session.durationMinutes), rpe: numberOrNull(session.rpe), notes: session.notes,
      exercises: session.exercises.map((item) => ({
        ...(item.entryId ? { entryId: item.entryId } : {}), exerciseId: item.exerciseId,
        sets: item.sets.map((set) => ({ ...set, ...Object.fromEntries(numberFields.map((field) => [field, numberOrNull(set[field])])) })),
        cardio: item.cardio ? { ...item.cardio, ...Object.fromEntries(cardioNumberFields.map((field) => [field, numberOrNull(item.cardio[field])])),
          calorieSource: item.cardio.calories === "" || item.cardio.calories == null ? null : item.cardio.calorieSource } : null,
      })),
    };
    const result = await mutate("patch", `/sessions/${session.id}`, body);
    if (result) setSession({ ...result, startedAt: inputDateTime(result.startedAt), endedAt: inputDateTime(result.endedAt) });
  };
  const reconcile = async () => {
    if (busy || !session) return;
    const controller = new AbortController();
    requests.current.add(controller);
    setBusy(true); setError(""); setMessage("");
    try {
      const params = { tenantId };
      const { data: total } = await api.get("/life/v1/health/fitness/progression", {
        params: { ...params, from: session.date, to: session.date }, signal: controller.signal,
      });
      if (!total.durationComplete || !Number.isSafeInteger(total.totalMinutes) ||
          total.totalMinutes < 0 || total.totalMinutes > 1440) {
        setError("reconcileUnavailable");
        return;
      }
      const { data: current } = await api.get(`/life/v1/health/metrics/${session.date}`, {
        params, signal: controller.signal,
      });
      if (!window.confirm(`${text.reconcilePrompt}\n${session.date}\n${text.existingActivity}: ${current.wellbeing.workoutMinutes ?? text.missing}\n${text.proposedActivity}: ${total.totalMinutes} min`)) return;
      const body = { version: current.version, expectedMinutes: total.totalMinutes, confirmReplace: true, timezone: session.timezone };
      const slot = `reconcile:${session.date}:${JSON.stringify(body)}`;
      const key = keys.current.get(slot) ?? crypto.randomUUID();
      keys.current.set(slot, key);
      await getCsrfToken();
      await api.post(`/life/v1/health/fitness/reconcile/${session.date}`, body, {
        params, signal: controller.signal, headers: { "Idempotency-Key": key },
      });
      keys.current.delete(slot);
      if (active.current) { setMessage(text.saved); setReload((value) => value + 1); }
    } catch (failure) {
      if (active.current && !controller.signal.aborted) {
        setError(failure.response?.status === 409 ? "conflict" : "save");
      }
    } finally {
      requests.current.delete(controller);
      if (active.current) setBusy(false);
    }
  };
  const editSession = (item) => setSession({ ...item, startedAt: inputDateTime(item.startedAt), endedAt: inputDateTime(item.endedAt) });
  const updateSessionExercise = (index, update) => setSession((current) => ({ ...current,
    exercises: current.exercises.map((item, itemIndex) => itemIndex === index ? { ...item, ...update } : item) }));
  const paginate = (key) => <div className="health-actions"><Button variant="secondary" disabled={page[key] === 1} onClick={() => setPage({ ...page, [key]: page[key] - 1 })}>{text.previous}</Button><span>{text.page} {page[key]}</span><Button variant="secondary" disabled={!data[key].hasMore} onClick={() => setPage({ ...page, [key]: page[key] + 1 })}>{text.next}</Button></div>;

  if (!data) return <p className="life-notice" role={error ? "alert" : "status"}>{error ? text.error : text.loading} {error && <Button onClick={() => setReload((value) => value + 1)}>{text.reload}</Button>}</p>;
  const library = [...data.exercises.system, ...data.exercises.items];
  const exerciseChoices = [{ value: "", label: text.chooseExercise }, ...library.filter((item) => item.status === "active").map((item) => ({ value: item.id, label: item.name }))];
  const selectExercise = (value) => library.find((item) => item.id === value);
  const changePlanItem = (index, field, value) => setPlan((current) => ({ ...current, exercises: current.exercises.map((item, itemIndex) => itemIndex === index ? { ...item, [field]: value } : item) }));
  const reorderPlan = (index, direction) => setPlan((current) => {
    const items = [...current.exercises]; const target = index + direction;
    if (target >= 0 && target < items.length) [items[index], items[target]] = [items[target], items[index]];
    return { ...current, exercises: items };
  });
  return <div className="health-page">
    <nav className="health-tabs" aria-label="Fitness">{["exercises", "templates", "sessions", "progress"].map((item) => <Button key={item} variant={section === item ? "primary" : "secondary"} onClick={() => setSection(item)}>{text[item]}</Button>)}</nav>
    {error && <p className="life-notice" role="alert">{error === "conflict" ? text.conflict : error === "reconcileUnavailable" ? text.reconcileUnavailable : text.error} <Button variant="ghost" onClick={() => setReload((value) => value + 1)}>{text.reload}</Button></p>}
    {message && <p className="life-notice" role="status">{message}</p>}
    {section === "exercises" && <>
      <WidgetCard module="health" title={editingExercise ? text.editExercise : text.newExercise}>
        <form className="health-form" onSubmit={saveExercise}>
          <TextField label={text.name} required maxLength={100} value={exercise.name} onChange={(event) => setExercise({ ...exercise, name: event.target.value })} />
          <SelectField label={text.type} value={exercise.type} options={choices(["strength", "cardio", "mobility", "bodyweight", "other"], text)} onChange={(event) => setExercise({ ...exercise, type: event.target.value })} />
          {["primaryMuscle", "secondaryMuscles", "equipment", "description", "technicalNotes"].map((field) => <TextField key={field} label={text[{ primaryMuscle: "muscle", secondaryMuscles: "secondary", equipment: "equipment", description: "description", technicalNotes: "technique" }[field]]} value={exercise[field]} onChange={(event) => setExercise({ ...exercise, [field]: event.target.value })} />)}
          <div className="health-actions"><Button type="submit" disabled={busy}>{text.save}</Button>{editingExercise && <Button variant="secondary" onClick={() => { setEditingExercise(null); setExercise(emptyExercise()); }}>{text.cancel}</Button>}</div>
        </form>
      </WidgetCard>
      <WidgetCard module="health" title={text.exercises}><ul className="health-list">{library.map((item) => <li key={item.id}><div><strong>{item.name}</strong> · {text[item.type]} · {text[item.source]} · {text[item.status]}<br />{item.primaryMuscle} {item.equipment}<details><summary>{text.details}</summary><p>{text.secondary}: {item.secondaryMuscles?.join(", ") || text.missing}</p><p>{text.description}: {item.description || text.missing}</p><p>{text.technique}: {item.technicalNotes || text.missing}</p></details></div>{item.source === "personal" && <div className="health-actions"><Button variant="secondary" onClick={() => { setEditingExercise(item); setExercise({ name: item.name, type: item.type, primaryMuscle: item.primaryMuscle, secondaryMuscles: item.secondaryMuscles.join(", "), equipment: item.equipment, description: item.description, technicalNotes: item.technicalNotes }); }}>{text.edit}</Button><Button variant="secondary" disabled={busy} onClick={() => mutate("patch", `/exercises/${item.id}`, { version: item.version, status: item.status === "active" ? "archived" : "active" })}>{item.status === "active" ? text.archive : text.restore}</Button></div>}</li>)}</ul>{paginate("exercises")}</WidgetCard>
    </>}
    {section === "templates" && <>
      <WidgetCard module="health" title={editingPlan ? text.editPlan : text.newPlan}>
        <form className="health-form" onSubmit={savePlan}>
          {["name", "description", "objective"].map((field) => <TextField key={field} label={text[field]} required={field === "name"} value={plan[field]} onChange={(event) => setPlan({ ...plan, [field]: event.target.value })} />)}
          <TextField label={text.plannedDuration} type="number" step="0.01" value={plan.durationMinutes ?? ""} onChange={(event) => setPlan({ ...plan, durationMinutes: event.target.value })} />
          <TextField label={text.day} type="number" min="0" max="6" value={plan.plannedDay ?? ""} onChange={(event) => setPlan({ ...plan, plannedDay: event.target.value })} />
          <div className="health-actions"><Button type="submit" disabled={busy}>{text.save}</Button>{editingPlan && <Button variant="secondary" onClick={() => { setEditingPlan(null); setPlan(emptyPlan()); }}>{text.cancel}</Button>}</div>
        </form>
        <SelectField label={text.chooseExercise} value={selectedExercise} options={exerciseChoices} onChange={(event) => setSelectedExercise(event.target.value)} />
        <Button variant="secondary" disabled={!selectedExercise} onClick={() => setPlan({ ...plan, exercises: [...plan.exercises, { exerciseId: selectedExercise, sets: "", reps: "", weightKg: "", restSeconds: "", durationMinutes: "" }] })}>{text.addExercise}</Button>
        <ul className="health-list">{plan.exercises.map((item, index) => <li key={`${item.exerciseId}-${index}`}><div><strong>{selectExercise(item.exerciseId)?.name ?? item.exerciseSnapshot?.name ?? item.exerciseId}</strong><div className="health-form">{[["sets", "plannedSets"], ["reps", "plannedReps"], ["weightKg", "plannedWeight"], ["restSeconds", "rest"], ["durationMinutes", "plannedDuration"]].map(([field, label]) => <TextField key={field} type="number" step="0.01" label={text[label]} value={item[field] ?? ""} onChange={(event) => changePlanItem(index, field, event.target.value)} />)}</div></div><div className="health-actions"><Button variant="secondary" onClick={() => reorderPlan(index, -1)}>{text.up}</Button><Button variant="secondary" onClick={() => reorderPlan(index, 1)}>{text.down}</Button><Button variant="ghost" onClick={() => setPlan({ ...plan, exercises: plan.exercises.filter((_, itemIndex) => itemIndex !== index) })}>{text.remove}</Button></div></li>)}</ul>
      </WidgetCard>
      <WidgetCard module="health" title={text.templates}>{data.templates.items.length === 0 ? <p>{text.noItems}</p> : <ul className="health-list">{data.templates.items.map((item) => <li key={item.id}><div><strong>{item.name}</strong> · {text[item.status]}</div><div className="health-actions"><Button variant="secondary" onClick={() => { setEditingPlan(item); setPlan({ name: item.name, description: item.description, objective: item.objective, durationMinutes: item.durationMinutes, plannedDay: item.plannedDay, exercises: item.exercises }); }}>{text.edit}</Button><Button variant="secondary" disabled={busy} onClick={() => { const name = window.prompt(text.copyName); if (name?.trim()) mutate("post", `/templates/${item.id}/duplicate`, { name }, true); }}>{text.duplicate}</Button><Button variant="secondary" disabled={busy} onClick={() => mutate("patch", `/templates/${item.id}`, { version: item.version, status: item.status === "active" ? "archived" : "active" })}>{item.status === "active" ? text.archive : text.restore}</Button></div></li>)}</ul>}{paginate("templates")}</WidgetCard>
    </>}
    {section === "sessions" && <>
      <WidgetCard module="health" title={text.createSession} description={text.journalHelp}>
        <form className="health-form" onSubmit={async (event) => {
          event.preventDefault();
          const { templateId, ...body } = newSession;
          const result = await mutate("post", "/sessions", { ...body, ...(templateId ? { templateId } : {}) }, true);
          if (result) editSession(result);
        }}>
          <TextField type="date" label={text.date} required value={newSession.date} onChange={(event) => setNewSession({ ...newSession, date: event.target.value })} />
          <TextField label={text.timezone} required value={newSession.timezone} onChange={(event) => setNewSession({ ...newSession, timezone: event.target.value })} />
          <SelectField label={text.type} value={newSession.type} options={choices(["strength", "cardio", "mobility", "bodyweight", "other"], text)} onChange={(event) => setNewSession({ ...newSession, type: event.target.value })} />
          <SelectField label={text.plan} value={newSession.templateId} options={[{ value: "", label: text.noPlan }, ...data.templates.items.filter((item) => item.status === "active").map((item) => ({ value: item.id, label: item.name }))]} onChange={(event) => setNewSession({ ...newSession, templateId: event.target.value })} />
          <Button type="submit" disabled={busy}>{text.createSession}</Button>
        </form>
      </WidgetCard>
      {session && <WidgetCard module="health" title={`${text.sessions}: ${session.date}`}>
        <form onSubmit={saveSession}>
          <div className="health-form">
            <TextField type="date" label={text.date} required value={session.date} onChange={(event) => setSession({ ...session, date: event.target.value })} />
            <TextField label={text.timezone} required value={session.timezone} onChange={(event) => setSession({ ...session, timezone: event.target.value })} />
            <SelectField label={text.type} value={session.type} options={choices(["strength", "cardio", "mobility", "bodyweight", "other"], text)} onChange={(event) => setSession({ ...session, type: event.target.value })} />
            <SelectField label={text.status} value={session.status} options={choices(["planned", "in_progress", "completed", "cancelled"], text)} onChange={(event) => setSession({ ...session, status: event.target.value })} />
            <TextField type="datetime-local" step="1" label={text.started} value={session.startedAt ?? ""} onChange={(event) => setSession({ ...session, startedAt: event.target.value })} />
            <TextField type="datetime-local" step="1" label={text.ended} value={session.endedAt ?? ""} onChange={(event) => setSession({ ...session, endedAt: event.target.value })} />
            <TextField type="number" step="0.01" label={text.duration} value={session.durationMinutes ?? ""} onChange={(event) => setSession({ ...session, durationMinutes: event.target.value })} />
            <TextField type="number" step="0.01" label={text.rpe} value={session.rpe ?? ""} onChange={(event) => setSession({ ...session, rpe: event.target.value })} />
            <TextField label={text.notes} value={session.notes ?? ""} onChange={(event) => setSession({ ...session, notes: event.target.value })} />
          </div>
          <div className="health-actions"><Button type="submit" disabled={busy}>{text.saveSession}</Button><Button variant="secondary" disabled={busy} onClick={reconcile}>{text.reconcile}</Button><Button variant="secondary" onClick={() => setSession(null)}>{text.cancel}</Button></div>
          {session.exercises.map((item, index) => <fieldset className="fitness-exercise" key={item.entryId ?? `${item.exerciseId}-${index}`}>
            <legend>{item.exerciseSnapshot?.name ?? selectExercise(item.exerciseId)?.name ?? item.exerciseId}</legend>
            {item.planned && <p>{text.plannedSets}: {item.planned.sets ?? text.missing} · {text.plannedReps}: {item.planned.reps ?? text.missing} · {text.plannedWeight}: {item.planned.weightKg ?? text.missing}</p>}
            {item.sets.map((set, setIndex) => <div className="fitness-set" key={setIndex}>
              <strong>{text.set} {setIndex + 1}</strong>
              <div className="health-form">
                <SelectField label={text.type} value={set.kind} options={choices(["warmup", "work"], text)} onChange={(event) => updateSessionExercise(index, { sets: item.sets.map((current, position) => position === setIndex ? { ...current, kind: event.target.value } : current) })} />
                <SelectField label={text.unit} value={set.unit} options={[{ value: "kg", label: "kg" }, { value: "lb", label: "lb" }]} onChange={(event) => updateSessionExercise(index, { sets: item.sets.map((current, position) => position === setIndex ? { ...current, unit: event.target.value } : current) })} />
                {[["reps", "reps"], ["weight", "weight"], ["durationSeconds", "seconds"], ["distanceMeters", "distance"], ["rpe", "rpe"], ["rir", "rir"]].map(([field, label]) => <TextField key={field} type="number" step="0.01" label={text[label]} value={set[field] ?? ""} onChange={(event) => updateSessionExercise(index, { sets: item.sets.map((current, position) => position === setIndex ? { ...current, [field]: event.target.value } : current) })} />)}
                <TextField label={text.notes} value={set.notes ?? ""} onChange={(event) => updateSessionExercise(index, { sets: item.sets.map((current, position) => position === setIndex ? { ...current, notes: event.target.value } : current) })} />
                <label className="health-mood"><input type="checkbox" checked={set.completed} onChange={(event) => updateSessionExercise(index, { sets: item.sets.map((current, position) => position === setIndex ? { ...current, completed: event.target.checked } : current) })} /> {text.done}</label>
              </div>
              <Button variant="ghost" onClick={() => updateSessionExercise(index, { sets: item.sets.filter((_, position) => position !== setIndex) })}>{text.remove}</Button>
            </div>)}
            <div className="health-actions"><Button variant="secondary" onClick={() => updateSessionExercise(index, { sets: [...item.sets, emptySet()] })}>{text.addSet}</Button><Button variant="secondary" onClick={() => updateSessionExercise(index, { cardio: item.cardio ? null : emptyCardio() })}>{item.cardio ? text.noCardio : text.addCardio}</Button><Button variant="ghost" onClick={() => setSession({ ...session, exercises: session.exercises.filter((_, position) => position !== index) })}>{text.remove}</Button></div>
            {item.cardio && <div className="health-form">
              <p>{text.lastSaved}: {text.speed}: {item.cardioMetrics?.speedKph ?? text.missing} · {text.pace}: {item.cardioMetrics?.paceSecondsPerKm ?? text.missing}</p>
              <TextField label={text.activity} required value={item.cardio.activity} onChange={(event) => updateSessionExercise(index, { cardio: { ...item.cardio, activity: event.target.value } })} />
              {[["durationSeconds", "seconds"], ["distanceMeters", "distance"], ["averageHeartRate", "averageHeart"], ["maxHeartRate", "maxHeart"], ["calories", "calories"]].map(([field, label]) => <TextField key={field} type="number" step="0.01" label={text[label]} value={item.cardio[field] ?? ""} onChange={(event) => updateSessionExercise(index, { cardio: { ...item.cardio, [field]: event.target.value } })} />)}
              <SelectField label={text.calorieSource} value={item.cardio.calorieSource ?? ""} options={[{ value: "", label: text.noCalories }, ...choices(["declared", "estimated"], text)]} onChange={(event) => updateSessionExercise(index, { cardio: { ...item.cardio, calorieSource: event.target.value } })} />
              <TextField label={text.notes} value={item.cardio.notes ?? ""} onChange={(event) => updateSessionExercise(index, { cardio: { ...item.cardio, notes: event.target.value } })} />
            </div>}
          </fieldset>)}
        </form>
        <SelectField label={text.chooseExercise} value={selectedExercise} options={exerciseChoices} onChange={(event) => setSelectedExercise(event.target.value)} />
        <Button variant="secondary" disabled={!selectedExercise} onClick={() => setSession({ ...session, exercises: [...session.exercises, { exerciseId: selectedExercise, exerciseSnapshot: selectExercise(selectedExercise), sets: [], cardio: null }] })}>{text.addExercise}</Button>
      </WidgetCard>}
      <WidgetCard module="health" title={text.history}>{data.sessions.items.length === 0 ? <p>{text.noItems}</p> : <ul className="health-list">{data.sessions.items.map((item) => <li key={item.id}><div><strong>{item.date}</strong> · {text[item.status]} · {item.durationMinutes ?? text.missing} min</div><div className="health-actions"><Button variant="secondary" onClick={() => editSession(item)}>{text.open}</Button><Button variant="ghost" disabled={busy} onClick={async () => { if (window.confirm(text.deleteConfirm)) { const result = await mutate("delete", `/sessions/${item.id}`, { version: item.version, confirm: "delete-workout" }); if (result && session?.id === item.id) setSession(null); } }}>{text.delete}</Button></div></li>)}</ul>}{paginate("sessions")}</WidgetCard>
    </>}
    {section === "progress" && <WidgetCard module="health" title={text.progress} description={text.journalHelp}>
      <div className="health-form"><TextField type="date" label={text.from} value={range.from} onChange={(event) => setRange({ ...range, from: event.target.value })} /><TextField type="date" label={text.to} value={range.to} onChange={(event) => setRange({ ...range, to: event.target.value })} /></div>
      <p>{text.completedSessions}: {data.progress.completedSessions} · {text.minutes}: {data.progress.totalMinutes ?? text.missing} · {text.average}: {data.progress.averageDuration ?? text.missing}{!data.progress.durationComplete && data.progress.completedSessions > 0 ? ` (${text.partial})` : ""}</p>
      {data.progress.exercises.length === 0 ? <p>{text.noItems}</p> : <ul className="health-list">{data.progress.exercises.map((item, index) => <li key={`${item.sessionId}-${index}`}><div><strong>{item.date}: {item.exerciseSnapshot.name}</strong><br />{text.set}: {item.sets} · {text.reps}: {item.reps ?? text.missing} · {text.volume}: {item.volumeKg ?? text.missing}{!item.volumeComplete && item.sets > 0 ? ` (${text.partial})` : ""} · {text.maxWeight}: {item.maxWeightKg ?? text.missing}</div></li>)}</ul>}
    </WidgetCard>}
  </div>;
};

FitnessPage.propTypes = { tenantId: PropTypes.string.isRequired, timezone: PropTypes.string.isRequired };
