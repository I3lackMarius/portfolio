import { useEffect, useMemo, useRef, useState } from "react";
import i18next from "i18next";
import { api, getCsrfToken } from "../../services/api.js";
import { Button, SelectField, TextField, WidgetCard } from "../components/index.js";
import { useLife } from "../LifeProvider.jsx";
import { DEFAULT_TIME_ZONE, getDateKey, shiftDateKey } from "../overview/data/dates.js";

const words = {
  en: {
    daily: "Daily planner", weekly: "Weekly planner", date: "Day", previous: "Previous", next: "Next",
    planned: "Planned minutes", actual: "Actual minutes", capacity: "Weekly capacity in minutes",
    over: "Planned time exceeds weekly capacity.", unknown: "Not configured", timezone: "Time zone",
    saveSettings: "Save settings", settings: "Planning settings", blocks: "Planning blocks", entries: "Time entries",
    scheduled: "Scheduled tasks", due: "Due tasks", occurrences: "Recurring occurrences", noItems: "None",
    addBlock: "Add block", addTime: "Record time", edit: "Edit", cancel: "Cancel", restore: "Restore", showCancelled: "Show cancelled", cancelled: "Cancelled", close: "Close",
    title: "Title", startDate: "Start date", endDate: "End date", start: "Start time", end: "End time",
    task: "Task", project: "Project", noTask: "No task", noProject: "No project", occurrenceDate: "Occurrence date",
    status: "Status", notes: "Notes", duration: "Duration in minutes", mode: "Time entry mode",
    durationMode: "Manual duration", intervalMode: "Time interval", save: "Save", create: "Create",
    earlier: "Earlier offset", later: "Later offset", reject: "Require an unambiguous time",
    startChoice: "Repeated start time", endChoice: "Repeated end time", conflict: "Overlaps another block",
    complete: "Complete", reopen: "Reopen", move: "Schedule task for selected day", selectedTask: "Task to schedule",
    allTasks: "Choose a task", moreTasks: "Load more tasks", moreProjects: "Load more projects",
    page: "Page", empty: "No planning data for this period.", loading: "Loading planning…",
    failure: "Unable to load or save. Check the dates, time zone and references; nonexistent local times are rejected.",
    stale: "This item changed in another session. Reload before saving.",
    explanation: "Planning does not register actual work. Overlapping blocks are allowed and marked.",
    statusOptions: { planned: "Planned", completed: "Completed", cancelled: "Cancelled" },
  },
  it: {
    daily: "Pianificazione giornaliera", weekly: "Pianificazione settimanale", date: "Giorno", previous: "Precedente", next: "Successivo",
    planned: "Minuti pianificati", actual: "Minuti effettivi", capacity: "Capacità settimanale in minuti",
    over: "Il tempo pianificato supera la capacità settimanale.", unknown: "Non configurata", timezone: "Fuso orario",
    saveSettings: "Salva impostazioni", settings: "Impostazioni pianificazione", blocks: "Blocchi pianificati", entries: "Tempo registrato",
    scheduled: "Attività pianificate", due: "Attività in scadenza", occurrences: "Occorrenze ricorrenti", noItems: "Nessuno",
    addBlock: "Aggiungi blocco", addTime: "Registra tempo", edit: "Modifica", cancel: "Annulla", restore: "Ripristina", showCancelled: "Mostra annullati", cancelled: "Annullato", close: "Chiudi",
    title: "Titolo", startDate: "Data iniziale", endDate: "Data finale", start: "Ora iniziale", end: "Ora finale",
    task: "Attività", project: "Progetto", noTask: "Nessuna attività", noProject: "Nessun progetto", occurrenceDate: "Data occorrenza",
    status: "Stato", notes: "Note", duration: "Durata in minuti", mode: "Modalità registrazione",
    durationMode: "Durata manuale", intervalMode: "Intervallo orario", save: "Salva", create: "Crea",
    earlier: "Primo offset", later: "Secondo offset", reject: "Richiedi orario non ambiguo",
    startChoice: "Ora iniziale ripetuta", endChoice: "Ora finale ripetuta", conflict: "Sovrapposto a un altro blocco",
    complete: "Completa", reopen: "Riapri", move: "Pianifica attività nel giorno selezionato", selectedTask: "Attività da pianificare",
    allTasks: "Seleziona un'attività", moreTasks: "Carica altre attività", moreProjects: "Carica altri progetti",
    page: "Pagina", empty: "Nessun dato di pianificazione nel periodo.", loading: "Caricamento pianificazione…",
    failure: "Impossibile caricare o salvare. Verifica date, fuso orario e collegamenti; gli orari locali inesistenti sono rifiutati.",
    stale: "L'elemento è stato modificato in un'altra sessione. Ricaricalo prima di salvare.",
    explanation: "La pianificazione non registra tempo effettivo. Le sovrapposizioni sono consentite e segnalate.",
    statusOptions: { planned: "Pianificato", completed: "Completato", cancelled: "Annullato" },
  },
};

const monday = (date) => shiftDateKey(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
const initialForm = (kind, date, timezone) => ({
  kind, title: "", date, endDate: date, startTime: "", endTime: "", timezone,
  startChoice: "reject", endChoice: "reject", taskId: "", projectId: "", occurrenceDate: "",
  status: kind === "block" ? "planned" : "active", notes: "", mode: "duration", minutes: "",
});
const formFor = (kind, item) => ({
  ...initialForm(kind, item.date, item.timezone || DEFAULT_TIME_ZONE), ...item,
  endDate: item.endDate || item.date, startTime: item.startTime || "", endTime: item.endTime || "",
  timezone: item.timezone || DEFAULT_TIME_ZONE, taskId: item.taskId || "", projectId: item.projectId || "",
  occurrenceDate: item.occurrenceDate || "", minutes: item.minutes ?? "", original: item,
});

export const ProductivityPlanning = () => {
  const { selectedTenantId } = useLife();
  const text = i18next.language?.startsWith("it") ? words.it : words.en;
  const [view, setView] = useState("daily");
  const [date, setDate] = useState(() => getDateKey(new Date(), DEFAULT_TIME_ZONE));
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState(null);
  const [capacity, setCapacity] = useState("");
  const [zone, setZone] = useState(DEFAULT_TIME_ZONE);
  const [tasks, setTasks] = useState([]);
  const [projects, setProjects] = useState([]);
  const [taskPage, setTaskPage] = useState(1);
  const [projectPage, setProjectPage] = useState(1);
  const [tasksMore, setTasksMore] = useState(false);
  const [projectsMore, setProjectsMore] = useState(false);
  const [scheduledTask, setScheduledTask] = useState("");
  const creationKey = useRef(null);
  const dates = useMemo(() => {
    const from = view === "weekly" ? monday(date) : date;
    return { from, to: view === "weekly" ? shiftDateKey(from, 6) : from };
  }, [date, view]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setData(null);
    api.get("/life/v1/productivity/planning", {
      params: { tenantId: selectedTenantId, ...dates, page, limit: 100, includeCancelled: String(includeCancelled) }, signal: controller.signal,
    }).then(({ data: result }) => {
      setData(result);
      setCapacity(result.settings.weeklyCapacityMinutes ?? "");
      setZone(result.settings.timezone);
    }).catch(() => { if (!controller.signal.aborted) setError("load"); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [selectedTenantId, dates, page, reload, includeCancelled]);

  useEffect(() => {
    const controller = new AbortController();
    api.get("/life/v1/productivity/tasks", {
      params: { tenantId: selectedTenantId, page: taskPage, limit: 100 }, signal: controller.signal,
    }).then(({ data: result }) => {
      setTasks((current) => taskPage === 1 ? result.items : [...current.filter((item) => !result.items.some((next) => next.id === item.id)), ...result.items]);
      setTasksMore(result.hasMore);
    }).catch(() => { if (!controller.signal.aborted) setError("load"); });
    return () => controller.abort();
  }, [selectedTenantId, taskPage, reload]);

  useEffect(() => {
    const controller = new AbortController();
    api.get("/life/v1/productivity/projects", {
      params: { tenantId: selectedTenantId, page: projectPage, limit: 100 }, signal: controller.signal,
    }).then(({ data: result }) => {
      setProjects((current) => projectPage === 1 ? result.items : [...current.filter((item) => !result.items.some((next) => next.id === item.id)), ...result.items]);
      setProjectsMore(result.hasMore);
    }).catch(() => { if (!controller.signal.aborted) setError("load"); });
    return () => controller.abort();
  }, [selectedTenantId, projectPage, reload]);

  const mutate = async (method, path, body) => {
    setBusy(true);
    setError("");
    try {
      await getCsrfToken();
      const signature = JSON.stringify({ path, body });
      if (method === "post" && creationKey.current?.signature !== signature) {
        creationKey.current = { signature, key: crypto.randomUUID() };
      }
      const { data: result } = await api.request({
        method, url: `/life/v1/productivity${path}`, data: body, params: { tenantId: selectedTenantId },
        ...(method === "post" ? { headers: { "Idempotency-Key": creationKey.current.key } } : {}),
      });
      creationKey.current = null;
      setReload((value) => value + 1);
      return result;
    } catch (failure) {
      setError(failure.response?.data?.code === "PRODUCTIVITY_VERSION_CONFLICT" ? "stale" : "save");
      return null;
    } finally { setBusy(false); }
  };
  const change = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const taskOptions = [{ value: "", label: text.noTask }, ...tasks.map((item) => ({ value: item.id, label: item.title }))];
  if (form?.taskId && !tasks.some((item) => item.id === form.taskId)) taskOptions.push({ value: form.taskId, label: text.task });
  const projectOptions = [{ value: "", label: text.noProject }, ...projects.map((item) => ({ value: item.id, label: item.name }))];
  if (form?.projectId && !projects.some((item) => item.id === form.projectId)) projectOptions.push({ value: form.projectId, label: text.project });
  const submit = async (event) => {
    event.preventDefault();
    const original = form.original;
    const referenceChanges = {};
    for (const field of ["taskId", "projectId", "occurrenceDate"]) {
      if (!original || form[field] !== (original[field] || "")) referenceChanges[field] = form[field] || null;
    }
    const common = {
      date: form.date, notes: form.notes, ...referenceChanges,
      ...(original ? { version: original.version } : {}),
    };
    const interval = {
      endDate: form.endDate || form.date, startTime: form.startTime, endTime: form.endTime,
      timezone: form.timezone, startChoice: form.startChoice, endChoice: form.endChoice,
    };
    const isBlock = form.kind === "block";
    const body = isBlock
      ? { ...common, ...interval, title: form.title, status: form.status }
      : { ...common, mode: form.mode, ...(form.mode === "duration" ? { minutes: Number(form.minutes) } : interval) };
    const base = isBlock ? "/planning/blocks" : "/time-entries";
    const result = await mutate(original ? "patch" : "post", original ? `${base}/${original.id}` : base, body);
    if (result) setForm(null);
  };
  const toggleCancelled = async (kind, item) => {
    const path = kind === "block" ? "/planning/blocks" : "/time-entries";
    const previous = [...item.events].reverse().find((event) => event.to === "cancelled" && event.from !== "cancelled");
    const status = item.status === "cancelled" ? (previous?.from || (kind === "block" ? "planned" : "active")) : "cancelled";
    await mutate("patch", `${path}/${item.id}`, { version: item.version, status });
  };
  const markTask = (task) => mutate("patch", `/tasks/${task.id}`, {
    version: task.version, status: task.status === "completed" ? "todo" : "completed",
  });
  const markOccurrence = (occurrence) => mutate("put", `/tasks/${occurrence.taskId}/occurrences/${occurrence.date}`, {
    version: occurrence.version, completed: !occurrence.completed,
  });
  const saveSettings = async (event) => {
    event.preventDefault();
    await mutate("put", "/settings", {
      version: data.settings.version, weeklyCapacityMinutes: capacity === "" ? null : Number(capacity), timezone: zone,
    });
  };
  const schedule = async () => {
    const task = tasks.find((item) => item.id === scheduledTask);
    if (task) await mutate("patch", `/tasks/${task.id}`, { version: task.version, plannedDate: date });
  };
  const days = view === "weekly" ? Array.from({ length: 7 }, (_, index) => shiftDateKey(dates.from, index)) : [date];
  const choiceOptions = [{ value: "reject", label: text.reject }, { value: "earlier", label: text.earlier }, { value: "later", label: text.later }];

  return <>
    <p>{text.explanation}</p>
    <div className="productivity-actions">
      <Button onClick={() => { setView("daily"); setPage(1); }} variant={view === "daily" ? "primary" : "secondary"}>{text.daily}</Button>
      <Button onClick={() => { setView("weekly"); setPage(1); }} variant={view === "weekly" ? "primary" : "secondary"}>{text.weekly}</Button>
      <Button onClick={() => { setDate((value) => shiftDateKey(value, view === "weekly" ? -7 : -1)); setPage(1); }} variant="secondary">{text.previous}</Button>
      <TextField label={text.date} onChange={(event) => { if (event.target.value) { setDate(event.target.value); setPage(1); } }} type="date" value={date} />
      <Button onClick={() => { setDate((value) => shiftDateKey(value, view === "weekly" ? 7 : 1)); setPage(1); }} variant="secondary">{text.next}</Button>
    </div>
    {error && <p className="life-inline-error" role="alert">{error === "stale" ? text.stale : text.failure}</p>}
    {loading && <p role="status">{text.loading}</p>}
    {data && <>
      <p>{text.planned}: {data.totals.plannedMinutes} · {text.actual}: {data.totals.actualMinutes} · {text.capacity}: {data.totals.weeklyCapacityMinutes ?? text.unknown}</p>
      {data.totals.overCapacity && <p role="status">{text.over}</p>}
      <form className="productivity-filters" onSubmit={saveSettings}>
        <TextField label={text.capacity} max="10080" min="0" onChange={(event) => setCapacity(event.target.value)} type="number" value={capacity} />
        <TextField label={text.timezone} onChange={(event) => setZone(event.target.value)} required value={zone} />
        <Button disabled={busy} type="submit">{text.saveSettings}</Button>
      </form>
      <div className="productivity-actions">
        <Button onClick={() => setForm(initialForm("block", date, data.settings.timezone))}>{text.addBlock}</Button>
        <Button onClick={() => setForm(initialForm("entry", date, data.settings.timezone))} variant="secondary">{text.addTime}</Button>
        <label><input checked={includeCancelled} onChange={(event) => { setIncludeCancelled(event.target.checked); setPage(1); }} type="checkbox" /> {text.showCancelled}</label>
      </div>
      <div className="productivity-filters">
        <SelectField label={text.selectedTask} onChange={(event) => setScheduledTask(event.target.value)} options={[{ value: "", label: text.allTasks }, ...tasks.filter((item) => !item.recurrence).map((item) => ({ value: item.id, label: item.title }))]} value={scheduledTask} />
        <Button disabled={!scheduledTask || busy} onClick={schedule} variant="secondary">{text.move}</Button>
        {tasksMore && <Button onClick={() => setTaskPage((value) => value + 1)} variant="secondary">{text.moreTasks}</Button>}
      </div>
      {form && <WidgetCard module="productivity" title={form.kind === "block" ? text.addBlock : text.addTime}>
        <form className="productivity-form" onSubmit={submit}>
          {form.kind === "block" && <TextField label={text.title} maxLength={200} onChange={(event) => change("title", event.target.value)} required value={form.title} />}
          <SelectField label={text.task} onChange={(event) => setForm((current) => ({ ...current, taskId: event.target.value, projectId: "", occurrenceDate: "" }))} options={taskOptions} required={form.kind === "entry"} value={form.taskId} />
          {form.taskId && tasks.find((item) => item.id === form.taskId)?.recurrence && <TextField label={text.occurrenceDate} onChange={(event) => change("occurrenceDate", event.target.value)} required type="date" value={form.occurrenceDate} />}
          <SelectField label={text.project} onChange={(event) => change("projectId", event.target.value)} options={projectOptions} value={form.projectId} />
          {projectsMore && <Button onClick={() => setProjectPage((value) => value + 1)} variant="secondary">{text.moreProjects}</Button>}
          <TextField label={text.startDate} onChange={(event) => change("date", event.target.value)} required type="date" value={form.date} />
          {form.kind === "entry" && <SelectField label={text.mode} onChange={(event) => change("mode", event.target.value)} options={[{ value: "duration", label: text.durationMode }, { value: "interval", label: text.intervalMode }]} value={form.mode} />}
          {form.kind === "entry" && form.mode === "duration" ? <TextField label={text.duration} max="10080" min="1" onChange={(event) => change("minutes", event.target.value)} required type="number" value={form.minutes} /> : <>
            <TextField label={text.endDate} onChange={(event) => change("endDate", event.target.value)} required type="date" value={form.endDate} />
            <TextField label={text.start} onChange={(event) => change("startTime", event.target.value)} required type="time" value={form.startTime} />
            <TextField label={text.end} onChange={(event) => change("endTime", event.target.value)} required type="time" value={form.endTime} />
            <TextField label={text.timezone} onChange={(event) => change("timezone", event.target.value)} required value={form.timezone} />
            <SelectField label={text.startChoice} onChange={(event) => change("startChoice", event.target.value)} options={choiceOptions} value={form.startChoice} />
            <SelectField label={text.endChoice} onChange={(event) => change("endChoice", event.target.value)} options={choiceOptions} value={form.endChoice} />
          </>}
          {form.kind === "block" && <SelectField label={text.status} onChange={(event) => change("status", event.target.value)} options={Object.entries(text.statusOptions).map(([value, label]) => ({ value, label }))} value={form.status} />}
          <TextField label={text.notes} maxLength={5000} onChange={(event) => change("notes", event.target.value)} value={form.notes} />
          <div className="productivity-actions"><Button disabled={busy} type="submit">{form.original ? text.save : text.create}</Button><Button onClick={() => setForm(null)} variant="ghost">{text.close}</Button></div>
        </form>
      </WidgetCard>}
      <div className="productivity-layout">{days.map((day) => {
        const scheduled = data.scheduled.filter((item) => item.plannedDate === day);
        const due = data.due.filter((item) => item.dueDate === day);
        const occurrences = data.occurrences.filter((item) => item.date === day);
        const blocks = data.blocks.filter((item) => item.date === day);
        const entries = data.entries.filter((item) => item.date === day);
        return <WidgetCard key={day} module="productivity" title={day}>
          <h3>{text.scheduled}</h3>{scheduled.length ? <ul>{scheduled.map((item) => <li key={item.id}>{item.title} · {item.priority} · {item.status} <Button disabled={busy} onClick={() => markTask(item)} variant="secondary">{item.status === "completed" ? text.reopen : text.complete}</Button></li>)}</ul> : <p>{text.noItems}</p>}
          <h3>{text.due}</h3>{due.length ? <ul>{due.map((item) => <li key={item.id}>{item.title} · {item.status}</li>)}</ul> : <p>{text.noItems}</p>}
          <h3>{text.occurrences}</h3>{occurrences.length ? <ul>{occurrences.map((item) => <li key={item.id}>{item.title} · {item.priority} <Button disabled={busy} onClick={() => markOccurrence(item)} variant="secondary">{item.completed ? text.reopen : text.complete}</Button></li>)}</ul> : <p>{text.noItems}</p>}
          <h3>{text.blocks}</h3>{blocks.length ? <ul>{blocks.map((item) => <li key={item.id}>{item.startTime}–{item.endTime} · {item.title} · {item.minutes} min {item.status === "cancelled" && <strong>{text.cancelled}</strong>} {item.hasConflict && <strong>{text.conflict}</strong>} <Button onClick={() => setForm(formFor("block", item))} variant="secondary">{text.edit}</Button> <Button disabled={busy} onClick={() => toggleCancelled("block", item)} variant="ghost">{item.status === "cancelled" ? text.restore : text.cancel}</Button></li>)}</ul> : <p>{text.noItems}</p>}
          <h3>{text.entries}</h3>{entries.length ? <ul>{entries.map((item) => <li key={item.id}>{tasks.find((task) => task.id === item.taskId)?.title || text.task} · {item.minutes} min {item.status === "cancelled" && <strong>{text.cancelled}</strong>} <Button onClick={() => setForm(formFor("entry", item))} variant="secondary">{text.edit}</Button> <Button disabled={busy} onClick={() => toggleCancelled("entry", item)} variant="ghost">{item.status === "cancelled" ? text.restore : text.cancel}</Button></li>)}</ul> : <p>{text.noItems}</p>}
        </WidgetCard>;
      })}</div>
      <div className="productivity-actions">
        <Button disabled={page === 1} onClick={() => setPage((value) => value - 1)} variant="secondary">{text.previous}</Button>
        <span>{text.page} {page}</span>
        <Button disabled={!Object.values(data.hasMore).some(Boolean)} onClick={() => setPage((value) => value + 1)} variant="secondary">{text.next}</Button>
      </div>
    </>}
  </>;
};
