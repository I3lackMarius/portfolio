import { useEffect, useMemo, useRef, useState } from "react";
import i18next from "i18next";
import { api, getCsrfToken } from "../../services/api.js";
import { Button, ModuleTheme, SelectField, TextField, WidgetCard } from "../components/index.js";
import { useLife } from "../LifeProvider.jsx";
import { DEFAULT_TIME_ZONE, getDateKey } from "../overview/data/dates.js";
import { ProductivityProjects } from "./ProductivityProjects.jsx";
import { ProductivityPlanning } from "./ProductivityPlanning.jsx";
import { ProductivityStatistics } from "./ProductivityStatistics.jsx";
import "./ProductivityPage.css";

const words = {
  en: {
    title: "Productivity", intro: "Your private tasks in this workspace.",
    inbox: "Inbox", today: "Today", upcoming: "Upcoming", all: "All tasks",
    completed: "Completed", quick: "Quick capture", add: "Add task", taskTitle: "Task title",
    search: "Search", priority: "Priority", sort: "Sort by", manual: "Manual order",
    anyStatus: "All statuses", tag: "Tag", dateField: "Date filter", from: "From", to: "Until",
    datePresence: "Date availability", anyDate: "Any date", withDate: "With date", withoutDate: "Without date",
    planned: "Planned date", due: "Due date", created: "Created date", allPriorities: "All priorities",
    status: "Status", description: "Description", notes: "Notes", dueTime: "Due time",
    timezone: "Time zone", estimate: "Estimate in minutes", tags: "Tags, separated by commas",
    order: "Manual order", save: "Save changes", close: "Close", archive: "Archive",
    restore: "Restore", archived: "Archived", loading: "Loading tasks…", empty: "No tasks match this view.",
    failed: "Unable to load or save tasks. Please try again.",
    conflict: "This task changed in another session. Reload it before saving.",
    previous: "Previous", next: "Next", detail: "Task details", overdue: "Overdue",
    subtask: "Add subtask", subtasks: "Subtasks", noSubtasks: "No subtasks yet.",
    parentCompleted: "Completing a parent does not complete its subtasks.",
    recurrence: "Recurrence", noRecurrence: "None", start: "Start date", end: "End date (optional)",
    dayOfWeek: "Day of week", dayOfMonth: "Day of month", useStartDay: "Use start date",
    active: "Recurrence active", immutable: "The recurrence schedule cannot be changed after creation.",
    occurrenceFrom: "Occurrences from", occurrenceTo: "Occurrences until", show: "Show occurrences",
    done: "Complete", reopen: "Reopen", occurrenceEmpty: "No occurrences in this period.",
    page: "Page", statistics: "Statistics",
    projects: "Projects", goals: "Goals", planning: "Planning", project: "Project", milestone: "Milestone",
    noProject: "No project", allProjects: "All projects", noMilestone: "No milestone", moreProjects: "Load more projects", moreMilestones: "Load more milestones",
    statuses: { inbox: "Inbox", todo: "To do", in_progress: "In progress", blocked: "Blocked", completed: "Completed", cancelled: "Cancelled" },
    priorities: { none: "None", low: "Low", medium: "Medium", high: "High", urgent: "Urgent" },
    frequencies: { daily: "Daily", weekly: "Weekly", monthly: "Monthly", quarterly: "Quarterly", yearly: "Yearly" },
    weekdays: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  },
  it: {
    title: "Produttività", intro: "Le tue attività private in questo spazio.",
    inbox: "Inbox", today: "Oggi", upcoming: "Prossimi giorni", all: "Tutte le attività",
    completed: "Completate", quick: "Acquisizione rapida", add: "Aggiungi attività", taskTitle: "Titolo attività",
    search: "Cerca", priority: "Priorità", sort: "Ordina per", manual: "Ordine manuale",
    anyStatus: "Tutti gli stati", tag: "Tag", dateField: "Filtro data", from: "Dal", to: "Al",
    datePresence: "Disponibilità data", anyDate: "Qualsiasi data", withDate: "Con data", withoutDate: "Senza data",
    planned: "Data pianificata", due: "Scadenza", created: "Data di creazione", allPriorities: "Tutte le priorità",
    status: "Stato", description: "Descrizione", notes: "Note", dueTime: "Ora di scadenza",
    timezone: "Fuso orario", estimate: "Stima in minuti", tags: "Tag separati da virgola",
    order: "Ordine manuale", save: "Salva modifiche", close: "Chiudi", archive: "Archivia",
    restore: "Ripristina", archived: "Archiviate", loading: "Caricamento attività…", empty: "Nessuna attività in questa vista.",
    failed: "Impossibile caricare o salvare le attività. Riprova.",
    conflict: "Questa attività è stata modificata in un'altra sessione. Ricaricala prima di salvare.",
    previous: "Precedente", next: "Successiva", detail: "Dettagli attività", overdue: "Scaduta",
    subtask: "Aggiungi sottoattività", subtasks: "Sottoattività", noSubtasks: "Nessuna sottoattività.",
    parentCompleted: "Completare un'attività non completa automaticamente le sue sottoattività.",
    recurrence: "Ricorrenza", noRecurrence: "Nessuna", start: "Data iniziale", end: "Data finale (facoltativa)",
    dayOfWeek: "Giorno della settimana", dayOfMonth: "Giorno del mese", useStartDay: "Usa la data iniziale",
    active: "Ricorrenza attiva", immutable: "La regola di ricorrenza non può essere modificata dopo la creazione.",
    occurrenceFrom: "Occorrenze dal", occurrenceTo: "Occorrenze al", show: "Mostra occorrenze",
    done: "Completa", reopen: "Riapri", occurrenceEmpty: "Nessuna occorrenza nel periodo.",
    page: "Pagina", statistics: "Statistiche",
    projects: "Progetti", goals: "Obiettivi", planning: "Pianificazione", project: "Progetto", milestone: "Milestone",
    noProject: "Nessun progetto", allProjects: "Tutti i progetti", noMilestone: "Nessuna milestone", moreProjects: "Carica altri progetti", moreMilestones: "Carica altre milestone",
    statuses: { inbox: "Inbox", todo: "Da fare", in_progress: "In corso", blocked: "Bloccata", completed: "Completata", cancelled: "Annullata" },
    priorities: { none: "Nessuna", low: "Bassa", medium: "Media", high: "Alta", urgent: "Urgente" },
    frequencies: { daily: "Giornaliera", weekly: "Settimanale", monthly: "Mensile", quarterly: "Trimestrale", yearly: "Annuale" },
    weekdays: ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"],
  },
};

const addDays = (date, days) => {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const toOptions = (values) => Object.entries(values).map(([value, label]) => ({ value, label }));
const draftFor = (task) => ({
  title: task.title,
  description: task.description,
  notes: task.notes,
  status: task.status,
  priority: task.priority,
  projectId: task.projectId || "",
  milestoneId: task.milestoneId || "",
  plannedDate: task.plannedDate || "",
  dueDate: task.dueDate || "",
  dueTime: task.dueTime || "",
  timezone: task.timezone || DEFAULT_TIME_ZONE,
  estimatedMinutes: task.estimatedMinutes ?? "",
  tags: task.tags.join(", "),
  order: String(task.order),
  recurrenceFrequency: task.recurrence?.frequency || "",
  recurrenceStart: task.recurrence?.startDate || "",
  recurrenceEnd: task.recurrence?.endDate || "",
  recurrenceDayOfWeek: task.recurrence?.dayOfWeek?.toString() ?? "",
  recurrenceDayOfMonth: task.recurrence?.dayOfMonth?.toString() ?? "",
  recurrenceActive: task.recurrence?.active ?? true,
});

export const ProductivityPage = () => {
  const { selectedTenantId } = useLife();
  const text = i18next.language?.startsWith("it") ? words.it : words.en;
  const today = getDateKey(new Date(), DEFAULT_TIME_ZONE);
  const [view, setView] = useState("inbox");
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [projectPage, setProjectPage] = useState(1);
  const [projects, setProjects] = useState([]);
  const [projectsMore, setProjectsMore] = useState(false);
  const [milestones, setMilestones] = useState([]);
  const [milestonePage, setMilestonePage] = useState(1);
  const [milestonesMore, setMilestonesMore] = useState(false);
  const [tagFilter, setTagFilter] = useState("");
  const [dateField, setDateField] = useState("plannedDate");
  const [datePresence, setDatePresence] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState("manual");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [list, setList] = useState({ items: [], hasMore: false });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [quickTitle, setQuickTitle] = useState("");
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState(null);
  const [subtasks, setSubtasks] = useState([]);
  const [subtaskPage, setSubtaskPage] = useState(1);
  const [subtasksMore, setSubtasksMore] = useState(false);
  const [subtaskTitle, setSubtaskTitle] = useState("");
  const [occurrences, setOccurrences] = useState(null);
  const [occurrenceFrom, setOccurrenceFrom] = useState(today);
  const [occurrenceTo, setOccurrenceTo] = useState(addDays(today, 30));
  const captureKeys = useRef({});
  const occurrenceController = useRef(null);
  const selectedTaskId = useRef(null);
  const selectedId = selected?.id;

  useEffect(() => () => occurrenceController.current?.abort(), []);

  const params = useMemo(() => {
    const result = { tenantId: selectedTenantId, page, limit: 30, sort };
    if (search.trim()) result.q = search.trim();
    if (priority) result.priority = priority;
    if (tagFilter.trim()) result.tag = tagFilter.trim();
    if (statusFilter) result.status = statusFilter;
    if (projectFilter) result.projectId = projectFilter;
    if (view === "inbox") result.status = "inbox";
    if (view === "completed") result.status = "completed";
    if (view === "archived") result.archived = "true";
    if (view === "today") Object.assign(result, { view: "today", today });
    if (view === "upcoming") Object.assign(result, { view: "upcoming", today, until: addDays(today, 7) });
    result.dateField = dateField;
    if (from) result.from = from;
    if (to) result.to = to;
    if (datePresence && !from && !to) result.datePresence = datePresence;
    return result;
  }, [selectedTenantId, page, sort, search, priority, statusFilter, projectFilter, tagFilter, dateField, datePresence, from, to, view, today]);

  useEffect(() => {
    if (["projects", "goals", "planning", "statistics"].includes(view)) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api.get("/life/v1/productivity/tasks", { params, signal: controller.signal })
      .then(({ data }) => setList(data))
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.response?.data?.code || "load");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [params, reload, view]);

  useEffect(() => {
    const controller = new AbortController();
    api.get("/life/v1/productivity/projects", {
      params: { tenantId: selectedTenantId, page: projectPage, limit: 100 }, signal: controller.signal,
    }).then(({ data }) => {
      setProjects((current) => projectPage === 1 ? data.items : [...current.filter((item) => !data.items.some((next) => next.id === item.id)), ...data.items]);
      setProjectsMore(data.hasMore);
    }).catch(() => { if (!controller.signal.aborted) setError("load"); });
    return () => controller.abort();
  }, [selectedTenantId, projectPage, view]);

  useEffect(() => { setMilestonePage(1); }, [selectedId, draft?.projectId]);

  useEffect(() => {
    if (!selectedId || !draft?.projectId) {
      setMilestones([]);
      return undefined;
    }
    const controller = new AbortController();
    api.get(`/life/v1/productivity/projects/${draft.projectId}/milestones`, {
      params: { tenantId: selectedTenantId, page: milestonePage, limit: 100 }, signal: controller.signal,
    }).then(({ data }) => {
      setMilestones((current) => milestonePage === 1 ? data.items : [...current.filter((item) => !data.items.some((next) => next.id === item.id)), ...data.items]);
      setMilestonesMore(data.hasMore);
    })
      .catch(() => { if (!controller.signal.aborted) setError("load"); });
    return () => controller.abort();
  }, [selectedId, draft?.projectId, selectedTenantId, milestonePage]);

  useEffect(() => {
    if (!selected || selected.parentTaskId) {
      setSubtasks([]);
      return undefined;
    }
    const controller = new AbortController();
    api.get("/life/v1/productivity/tasks", {
      params: { tenantId: selectedTenantId, parentTaskId: selected.id, page: subtaskPage, limit: 30 },
      signal: controller.signal,
    }).then(({ data }) => { setSubtasks(data.items); setSubtasksMore(data.hasMore); })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.response?.data?.code || "load");
      });
    return () => controller.abort();
  }, [selected, selectedTenantId, reload, subtaskPage]);

  const showError = (failure) =>
    setError(failure.response?.data?.code === "PRODUCTIVITY_VERSION_CONFLICT" ? "conflict" : "save");
  const abortOccurrences = () => {
    if (occurrenceController.current) {
      occurrenceController.current.abort();
      occurrenceController.current = null;
      setBusy(false);
    }
  };
  const mutate = async (method, path, body, options = {}) => {
    setBusy(true);
    setError("");
    try {
      await getCsrfToken();
      const { data } = await api.request({
        method, url: `/life/v1/productivity${path}`, data: body,
        params: { tenantId: selectedTenantId }, ...options,
      });
      setReload((current) => current + 1);
      return data;
    } catch (failure) {
      showError(failure);
      return null;
    } finally {
      setBusy(false);
    }
  };
  const selectTask = (task) => {
    abortOccurrences();
    selectedTaskId.current = task.id;
    setSelected(task);
    setDraft(draftFor(task));
    setOccurrences(null);
    setSubtaskTitle("");
    setSubtaskPage(1);
  };
  const updateDraft = (field, value) => setDraft((current) => ({ ...current, [field]: value }));
  const capture = async (event, parentTaskId = null) => {
    event.preventDefault();
    const title = parentTaskId ? subtaskTitle : quickTitle;
    const slot = parentTaskId || "quick";
    const previous = captureKeys.current[slot];
    const key = previous?.title === title ? previous.key : crypto.randomUUID();
    captureKeys.current[slot] = { title, key };
    const created = await mutate("post", "/tasks", { title, ...(parentTaskId ? { parentTaskId } : {}) }, {
      headers: { "Idempotency-Key": key },
    });
    if (created) {
      delete captureKeys.current[slot];
      if (parentTaskId) setSubtaskTitle("");
      else setQuickTitle("");
    }
  };
  const save = async (event) => {
    event.preventDefault();
    const body = {
      version: selected.version,
      title: draft.title,
      description: draft.description,
      notes: draft.notes,
      status: draft.status,
      priority: draft.priority,
      plannedDate: draft.plannedDate || null,
      dueDate: draft.dueDate || null,
      dueTime: draft.dueTime || null,
      timezone: draft.dueTime ? draft.timezone : null,
      estimatedMinutes: draft.estimatedMinutes === "" ? null : Number(draft.estimatedMinutes),
      tags: draft.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
      order: Number(draft.order),
      ...(draft.projectId !== (selected.projectId || "") ? { projectId: draft.projectId || null } : {}),
      ...(draft.milestoneId !== (selected.milestoneId || "") ? { milestoneId: draft.milestoneId || null } : {}),
    };
    if (selected.recurrence) {
      body.recurrence = { ...selected.recurrence, active: draft.recurrenceActive };
    } else if (draft.recurrenceFrequency) {
      body.recurrence = {
        frequency: draft.recurrenceFrequency,
        startDate: draft.recurrenceStart,
        endDate: draft.recurrenceEnd || null,
        active: draft.recurrenceActive,
        ...(draft.recurrenceFrequency === "weekly" && draft.recurrenceDayOfWeek !== "" ? { dayOfWeek: Number(draft.recurrenceDayOfWeek) } : {}),
        ...(["monthly", "quarterly", "yearly"].includes(draft.recurrenceFrequency) && draft.recurrenceDayOfMonth !== "" ? { dayOfMonth: Number(draft.recurrenceDayOfMonth) } : {}),
      };
    }
    const taskId = selected.id;
    const updated = await mutate("patch", `/tasks/${taskId}`, body);
    if (updated && selectedTaskId.current === taskId) selectTask(updated);
  };
  const archive = async () => {
    const taskId = selected.id;
    const updated = await mutate("post", `/tasks/${taskId}/archive`, {
      version: selected.version, archived: !selected.archived,
    });
    if (updated && selectedTaskId.current === taskId) {
      abortOccurrences();
      selectedTaskId.current = null;
      setSelected(null);
      setDraft(null);
    }
  };
  const toggleSubtask = async (task) => {
    await mutate("patch", `/tasks/${task.id}`, {
      version: task.version, status: task.status === "completed" ? "todo" : "completed",
    });
  };
  const loadOccurrences = async () => {
    occurrenceController.current?.abort();
    const controller = new AbortController();
    occurrenceController.current = controller;
    setBusy(true);
    setError("");
    try {
      const { data } = await api.get(`/life/v1/productivity/tasks/${selected.id}/occurrences`, {
        params: { tenantId: selectedTenantId, from: occurrenceFrom, to: occurrenceTo },
        signal: controller.signal,
      });
      if (!controller.signal.aborted) setOccurrences(data.items);
    } catch (failure) {
      if (!controller.signal.aborted) showError(failure);
    } finally {
      if (!controller.signal.aborted) {
        occurrenceController.current = null;
        setBusy(false);
      }
    }
  };
  const toggleOccurrence = async (occurrence) => {
    const taskId = selected.id;
    const updated = await mutate("put", `/tasks/${selected.id}/occurrences/${occurrence.date}`, {
      version: occurrence.version, completed: !occurrence.completed,
    });
    if (updated && selectedTaskId.current === taskId) {
      setOccurrences((current) => current?.map((item) => item.date === updated.date ? updated : item));
    }
  };

  return (
    <ModuleTheme className="life-page productivity-page" module="productivity">
      <header className="life-page-heading"><div><h1>{text.title}</h1><p>{text.intro}</p></div></header>
      <nav aria-label={text.title} className="productivity-nav">
        {["inbox", "today", "upcoming", "all", "completed", "archived", "projects", "goals", "planning", "statistics"].map((item) => (
          <Button aria-current={view === item ? "page" : undefined} key={item} onClick={() => { abortOccurrences(); selectedTaskId.current = null; setView(item); setPage(1); setProjectPage(1); setSelected(null); }} variant={view === item ? "primary" : "secondary"}>{text[item]}</Button>
        ))}
      </nav>
      {view === "statistics" ? <ProductivityStatistics /> : view === "planning" ? <ProductivityPlanning /> : view === "projects" || view === "goals" ? <ProductivityProjects key={view} mode={view} /> : <>
      <form className="productivity-capture" onSubmit={(event) => capture(event)}>
        <TextField label={text.quick} maxLength={200} onChange={(event) => setQuickTitle(event.target.value)} required value={quickTitle} />
        <Button disabled={busy} type="submit">{text.add}</Button>
      </form>
      <div className="productivity-filters">
        <TextField label={text.search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} value={search} />
        <SelectField label={text.priority} onChange={(event) => { setPriority(event.target.value); setPage(1); }} options={[{ value: "", label: text.allPriorities }, ...toOptions(text.priorities)]} value={priority} />
        <SelectField disabled={view === "inbox" || view === "completed"} label={text.status} onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }} options={[{ value: "", label: text.anyStatus }, ...toOptions(text.statuses)]} value={statusFilter} />
        <SelectField label={text.project} onChange={(event) => { setProjectFilter(event.target.value); setPage(1); }} options={[{ value: "", label: text.allProjects }, ...projects.map((item) => ({ value: item.id, label: item.name }))]} value={projectFilter} />
        <TextField label={text.tag} maxLength={50} onChange={(event) => { setTagFilter(event.target.value); setPage(1); }} value={tagFilter} />
        <SelectField label={text.dateField} onChange={(event) => { setDateField(event.target.value); setPage(1); }} options={[{ value: "plannedDate", label: text.planned }, { value: "dueDate", label: text.due }]} value={dateField} />
        <TextField label={text.from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} type="date" value={from} />
        <TextField label={text.to} onChange={(event) => { setTo(event.target.value); setPage(1); }} type="date" value={to} />
        <SelectField disabled={Boolean(from || to)} label={text.datePresence} onChange={(event) => { setDatePresence(event.target.value); setPage(1); }} options={[{ value: "", label: text.anyDate }, { value: "with", label: text.withDate }, { value: "without", label: text.withoutDate }]} value={datePresence} />
        <SelectField label={text.sort} onChange={(event) => setSort(event.target.value)} options={[
          { value: "manual", label: text.manual }, { value: "priority", label: text.priority },
          { value: "planned", label: text.planned }, { value: "due", label: text.due }, { value: "created", label: text.created },
        ]} value={sort} />
        {projectsMore && <Button onClick={() => setProjectPage((value) => value + 1)} variant="secondary">{text.moreProjects}</Button>}
      </div>
      {error && <p className="life-inline-error" role="alert">{error === "conflict" ? text.conflict : text.failed}</p>}
      <div className="productivity-layout">
        <WidgetCard module="productivity" title={text[view]}>
          {loading ? <p role="status">{text.loading}</p> : list.items.length === 0 ? <p>{text.empty}</p> : (
            <ul className="productivity-list">
              {list.items.map((task) => (
                <li className="productivity-list__item" key={task.id}>
                  <button className="productivity-task" onClick={() => selectTask(task)} type="button">
                    <strong>{task.title}</strong>
                    <span>{text.statuses[task.status]} · {text.priorities[task.priority]}</span>
                    {task.plannedDate && <span>{text.planned}: {task.plannedDate}</span>}
                    {task.dueDate && <span>{text.due}: {task.dueDate}{task.dueDate < today && !["completed", "cancelled"].includes(task.status) ? ` · ${text.overdue}` : ""}</span>}
                    {task.subtasks?.total > 0 && <span>{text.subtasks}: {task.subtasks.completed}/{task.subtasks.total}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="productivity-actions"><Button disabled={page === 1 || loading} onClick={() => setPage((value) => value - 1)} variant="secondary">{text.previous}</Button><span>{text.page} {page}</span><Button disabled={!list.hasMore || loading} onClick={() => setPage((value) => value + 1)} variant="secondary">{text.next}</Button></div>
        </WidgetCard>
        {selected && draft && <WidgetCard module="productivity" title={text.detail}>
          <form className="productivity-form" onSubmit={save}>
            <TextField label={text.taskTitle} maxLength={200} onChange={(event) => updateDraft("title", event.target.value)} required value={draft.title} />
            <TextField label={text.description} maxLength={5000} onChange={(event) => updateDraft("description", event.target.value)} value={draft.description} />
            <SelectField label={text.status} onChange={(event) => updateDraft("status", event.target.value)} options={toOptions(text.statuses).filter((option) => !draft.recurrenceFrequency || option.value !== "completed")} value={draft.status} />
            <SelectField label={text.priority} onChange={(event) => updateDraft("priority", event.target.value)} options={toOptions(text.priorities)} value={draft.priority} />
            <SelectField label={text.project} onChange={(event) => setDraft((current) => ({ ...current, projectId: event.target.value, milestoneId: "" }))} options={[
              { value: "", label: text.noProject },
              ...projects.map((item) => ({ value: item.id, label: item.name })),
              ...(draft.projectId && !projects.some((item) => item.id === draft.projectId) ? [{ value: draft.projectId, label: text.archived }] : []),
            ]} value={draft.projectId} />
            {draft.projectId && <SelectField label={text.milestone} onChange={(event) => updateDraft("milestoneId", event.target.value)} options={[
              { value: "", label: text.noMilestone },
              ...milestones.map((item) => ({ value: item.id, label: item.name })),
              ...(draft.milestoneId && !milestones.some((item) => item.id === draft.milestoneId) ? [{ value: draft.milestoneId, label: text.milestone }] : []),
            ]} value={draft.milestoneId} />}
            {draft.projectId && milestonesMore && <Button onClick={() => setMilestonePage((value) => value + 1)} variant="secondary">{text.moreMilestones}</Button>}
            <TextField label={text.planned} onChange={(event) => updateDraft("plannedDate", event.target.value)} type="date" value={draft.plannedDate} />
            <TextField label={text.due} onChange={(event) => updateDraft("dueDate", event.target.value)} type="date" value={draft.dueDate} />
            <TextField label={text.dueTime} onChange={(event) => updateDraft("dueTime", event.target.value)} type="time" value={draft.dueTime} />
            {draft.dueTime && <TextField label={text.timezone} onChange={(event) => updateDraft("timezone", event.target.value)} required value={draft.timezone} />}
            <TextField label={text.estimate} min="0" onChange={(event) => updateDraft("estimatedMinutes", event.target.value)} type="number" value={draft.estimatedMinutes} />
            <TextField label={text.tags} onChange={(event) => updateDraft("tags", event.target.value)} value={draft.tags} />
            <TextField label={text.notes} maxLength={5000} onChange={(event) => updateDraft("notes", event.target.value)} value={draft.notes} />
            <TextField label={text.order} onChange={(event) => updateDraft("order", event.target.value)} type="number" value={draft.order} />
            {!selected.parentTaskId && <>
              <SelectField disabled={Boolean(selected.recurrence)} label={text.recurrence} onChange={(event) => updateDraft("recurrenceFrequency", event.target.value)} options={[{ value: "", label: text.noRecurrence }, ...toOptions(text.frequencies)]} value={draft.recurrenceFrequency} />
              {draft.recurrenceFrequency && <>
                <TextField disabled={Boolean(selected.recurrence)} label={text.start} onChange={(event) => updateDraft("recurrenceStart", event.target.value)} required type="date" value={draft.recurrenceStart} />
                <TextField disabled={Boolean(selected.recurrence)} label={text.end} onChange={(event) => updateDraft("recurrenceEnd", event.target.value)} type="date" value={draft.recurrenceEnd} />
                {draft.recurrenceFrequency === "weekly" && <SelectField disabled={Boolean(selected.recurrence)} label={text.dayOfWeek} onChange={(event) => updateDraft("recurrenceDayOfWeek", event.target.value)} options={[{ value: "", label: text.useStartDay }, ...text.weekdays.map((label, index) => ({ value: String(index), label }))]} value={draft.recurrenceDayOfWeek} />}
                {["monthly", "quarterly", "yearly"].includes(draft.recurrenceFrequency) && <TextField disabled={Boolean(selected.recurrence)} label={text.dayOfMonth} max="31" min="1" onChange={(event) => updateDraft("recurrenceDayOfMonth", event.target.value)} type="number" value={draft.recurrenceDayOfMonth} />}
                <label><input checked={draft.recurrenceActive} onChange={(event) => updateDraft("recurrenceActive", event.target.checked)} type="checkbox" /> {text.active}</label>
                {selected.recurrence && <p>{text.immutable}</p>}
              </>}
            </>}
            <div className="productivity-actions"><Button disabled={busy || selected.archived} type="submit">{text.save}</Button><Button disabled={busy} onClick={archive} variant="secondary">{selected.archived ? text.restore : text.archive}</Button><Button onClick={() => { abortOccurrences(); selectedTaskId.current = null; setSelected(null); setDraft(null); }} variant="ghost">{text.close}</Button></div>
          </form>
          {!selected.parentTaskId && <div className="productivity-subtasks">
            <h3>{text.subtasks}</h3><p>{text.parentCompleted}</p>
            {subtasks.length === 0 ? <p>{text.noSubtasks}</p> : <ul>{subtasks.map((task) => <li key={task.id}>{task.title} <Button disabled={busy} onClick={() => toggleSubtask(task)} variant="secondary">{task.status === "completed" ? text.reopen : text.done}</Button></li>)}</ul>}
            <div className="productivity-actions"><Button disabled={subtaskPage === 1} onClick={() => setSubtaskPage((value) => value - 1)} variant="secondary">{text.previous}</Button><span>{text.page} {subtaskPage}</span><Button disabled={!subtasksMore} onClick={() => setSubtaskPage((value) => value + 1)} variant="secondary">{text.next}</Button></div>
            <form className="productivity-capture" onSubmit={(event) => capture(event, selected.id)}><TextField label={text.subtask} maxLength={200} onChange={(event) => setSubtaskTitle(event.target.value)} required value={subtaskTitle} /><Button disabled={busy || selected.archived} type="submit">{text.add}</Button></form>
          </div>}
          {selected.recurrence && <div className="productivity-subtasks">
            <h3>{text.recurrence}</h3>
            <div className="productivity-filters"><TextField label={text.occurrenceFrom} onChange={(event) => setOccurrenceFrom(event.target.value)} type="date" value={occurrenceFrom} /><TextField label={text.occurrenceTo} onChange={(event) => setOccurrenceTo(event.target.value)} type="date" value={occurrenceTo} /><Button disabled={busy} onClick={loadOccurrences} variant="secondary">{text.show}</Button></div>
            {occurrences && (occurrences.length ? <ul>{occurrences.map((item) => <li key={item.date}>{item.date} <Button disabled={busy} onClick={() => toggleOccurrence(item)} variant="secondary">{item.completed ? text.reopen : text.done}</Button></li>)}</ul> : <p>{text.occurrenceEmpty}</p>)}
          </div>}
        </WidgetCard>}
      </div>
      </>}
    </ModuleTheme>
  );
};
