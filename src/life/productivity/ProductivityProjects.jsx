import { useEffect, useRef, useState } from "react";
import i18next from "i18next";
import PropTypes from "prop-types";
import { api, getCsrfToken } from "../../services/api.js";
import { Button, SelectField, TextField, WidgetCard } from "../components/index.js";
import { useLife } from "../LifeProvider.jsx";

const words = {
  en: {
    projects: "Projects", goals: "Goals", newProject: "New project", newGoal: "New goal", create: "Create",
    name: "Name", title: "Title", description: "Description", status: "Status", priority: "Priority",
    start: "Start date", due: "Target date", tags: "Tags, separated by commas", area: "Area",
    category: "Category", measurement: "Measurement", initial: "Initial value", target: "Target",
    current: "Current value", unit: "Unit", achieved: "Achieved", project: "Linked project",
    noProject: "No project", goal: "Linked milestone goal", noGoal: "No goal", save: "Save",
    cancel: "Close", loading: "Loading…", empty: "Nothing here yet.", error: "Unable to load or save. Please try again.",
    conflict: "This item changed in another session. Close and reopen it before saving.",
    progress: "Progress", unavailable: "Not available", remaining: "Remaining", days: "days",
    milestones: "Milestones", tasks: "Tasks", addMilestone: "Add milestone", editMilestone: "Edit milestone",
    order: "Order", history: "History", previous: "Previous", next: "Next", page: "Page",
    metrics: "Completed / total tasks; this is not necessarily actual work progress.",
    total: "Total", done: "Completed", open: "Open", blocked: "Blocked", estimate: "Estimated minutes",
    actual: "Actual minutes", unestimated: "Tasks without estimate", activity: "Last activity",
    archived: "Show archived", activeOnly: "Show active", noItems: "None", moreProjects: "Load more projects",
    moreGoals: "Load more goals",
    statuses: { planned: "Planned", active: "Active", paused: "Paused", completed: "Completed", cancelled: "Cancelled", archived: "Archived" },
    milestoneStatuses: { planned: "Planned", completed: "Completed", cancelled: "Cancelled" },
    priorities: { none: "None", low: "Low", medium: "Medium", high: "High", urgent: "Urgent" },
    measurements: { binary: "Binary", numeric: "Numeric", milestones: "Linked milestones" },
  },
  it: {
    projects: "Progetti", goals: "Obiettivi", newProject: "Nuovo progetto", newGoal: "Nuovo obiettivo", create: "Crea",
    name: "Nome", title: "Titolo", description: "Descrizione", status: "Stato", priority: "Priorità",
    start: "Data iniziale", due: "Data obiettivo", tags: "Tag separati da virgola", area: "Area",
    category: "Categoria", measurement: "Misurazione", initial: "Valore iniziale", target: "Target",
    current: "Valore corrente", unit: "Unità", achieved: "Raggiunto", project: "Progetto collegato",
    noProject: "Nessun progetto", goal: "Obiettivo a milestone collegato", noGoal: "Nessun obiettivo", save: "Salva",
    cancel: "Chiudi", loading: "Caricamento…", empty: "Nessun elemento presente.", error: "Impossibile caricare o salvare. Riprova.",
    conflict: "L'elemento è stato modificato in un'altra sessione. Chiudilo e riaprilo prima di salvare.",
    progress: "Avanzamento", unavailable: "Non disponibile", remaining: "Rimanente", days: "giorni",
    milestones: "Milestone", tasks: "Attività", addMilestone: "Aggiungi milestone", editMilestone: "Modifica milestone",
    order: "Ordine", history: "Cronologia", previous: "Precedente", next: "Successiva", page: "Pagina",
    metrics: "Attività completate / totali; non rappresenta necessariamente il lavoro effettivo.",
    total: "Totali", done: "Completate", open: "Aperte", blocked: "Bloccate", estimate: "Minuti stimati",
    actual: "Minuti effettivi", unestimated: "Attività senza stima", activity: "Ultima attività",
    archived: "Mostra archiviate", activeOnly: "Mostra attive", noItems: "Nessuno", moreProjects: "Carica altri progetti",
    moreGoals: "Carica altri obiettivi",
    statuses: { planned: "Pianificato", active: "Attivo", paused: "In pausa", completed: "Completato", cancelled: "Annullato", archived: "Archiviato" },
    milestoneStatuses: { planned: "Pianificata", completed: "Completata", cancelled: "Annullata" },
    priorities: { none: "Nessuna", low: "Bassa", medium: "Media", high: "Alta", urgent: "Urgente" },
    measurements: { binary: "Binaria", numeric: "Numerica", milestones: "Milestone collegate" },
  },
};

const options = (values) => Object.entries(values).map(([value, label]) => ({ value, label }));
const emptyDraft = (mode) => mode === "projects"
  ? { name: "", description: "", status: "planned", priority: "none", startDate: "", dueDate: "", tags: "", area: "" }
  : { title: "", description: "", category: "", startDate: "", targetDate: "", status: "planned", measurement: "binary", initialValue: "", targetValue: "", currentValue: "", unit: "", achieved: false, projectId: "" };
const draftFor = (mode, item) => mode === "projects"
  ? { ...emptyDraft(mode), ...item, startDate: item.startDate || "", dueDate: item.dueDate || "", tags: item.tags.join(", ") }
  : { ...emptyDraft(mode), ...item, startDate: item.startDate || "", targetDate: item.targetDate || "", initialValue: item.initialValue ?? "", targetValue: item.targetValue ?? "", currentValue: item.currentValue ?? "", projectId: item.projectId || "" };
const milestoneDraft = (item) => item
  ? { ...item, targetDate: item.targetDate || "", goalId: item.goalId || "", initialGoalId: item.goalId || "" }
  : { name: "", description: "", targetDate: "", status: "planned", order: 0, goalId: "" };
const percent = (value, unavailable) => value == null ? unavailable : `${Number(value.toFixed(1))}%`;

export const ProductivityProjects = ({ mode }) => {
  const { selectedTenantId } = useLife();
  const text = i18next.language?.startsWith("it") ? words.it : words.en;
  const [page, setPage] = useState(1);
  const [archived, setArchived] = useState(false);
  const [reload, setReload] = useState(0);
  const [list, setList] = useState({ items: [], hasMore: false });
  const [projectChoices, setProjectChoices] = useState([]);
  const [goalChoices, setGoalChoices] = useState([]);
  const [projectChoicesPage, setProjectChoicesPage] = useState(1);
  const [goalChoicesPage, setGoalChoicesPage] = useState(1);
  const [projectsMore, setProjectsMore] = useState(false);
  const [goalsMore, setGoalsMore] = useState(false);
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState(null);
  const [milestones, setMilestones] = useState({ items: [], hasMore: false });
  const [tasks, setTasks] = useState({ items: [], hasMore: false });
  const [milestonePage, setMilestonePage] = useState(1);
  const [taskPage, setTaskPage] = useState(1);
  const [milestone, setMilestone] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const createKey = useRef(null);
  const selectedRef = useRef(null);
  const path = `/life/v1/productivity/${mode}`;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api.get(path, { params: { tenantId: selectedTenantId, page, limit: 30, ...(archived ? { status: "archived" } : {}) }, signal: controller.signal })
      .then(({ data }) => setList(data))
      .catch(() => { if (!controller.signal.aborted) setError("load"); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [path, selectedTenantId, page, archived, reload]);

  useEffect(() => {
    const controller = new AbortController();
    api.get("/life/v1/productivity/projects", { params: { tenantId: selectedTenantId, page: projectChoicesPage, limit: 100 }, signal: controller.signal })
      .then(({ data }) => {
        setProjectChoices((current) => projectChoicesPage === 1 ? data.items : [...current.filter((item) => !data.items.some((next) => next.id === item.id)), ...data.items]);
        setProjectsMore(data.hasMore);
      }).catch(() => { if (!controller.signal.aborted) setError("load"); });
    return () => controller.abort();
  }, [selectedTenantId, projectChoicesPage, reload]);

  useEffect(() => {
    const controller = new AbortController();
    api.get("/life/v1/productivity/goals", { params: { tenantId: selectedTenantId, page: goalChoicesPage, limit: 100 }, signal: controller.signal })
      .then(({ data }) => {
        const items = data.items.filter((item) => item.measurement === "milestones");
        setGoalChoices((current) => goalChoicesPage === 1 ? items : [...current.filter((item) => !items.some((next) => next.id === item.id)), ...items]);
        setGoalsMore(data.hasMore);
      }).catch(() => { if (!controller.signal.aborted) setError("load"); });
    return () => controller.abort();
  }, [selectedTenantId, goalChoicesPage, reload]);

  useEffect(() => {
    if (mode !== "projects" || !selected?.id) return undefined;
    const controller = new AbortController();
    Promise.all([
      api.get(`${path}/${selected.id}/milestones`, { params: { tenantId: selectedTenantId, page: milestonePage, limit: 30 }, signal: controller.signal }),
      api.get("/life/v1/productivity/tasks", { params: { tenantId: selectedTenantId, projectId: selected.id, page: taskPage, limit: 30 }, signal: controller.signal }),
    ]).then(([milestoneResult, taskResult]) => {
      setMilestones(milestoneResult.data);
      setTasks(taskResult.data);
    }).catch(() => { if (!controller.signal.aborted) setError("load"); });
    return () => controller.abort();
  }, [mode, path, selected?.id, selectedTenantId, milestonePage, taskPage, reload]);

  const close = () => { selectedRef.current = null; setSelected(null); setDraft(null); setMilestone(null); };
  const open = (item) => {
    selectedRef.current = item.id;
    setSelected(item);
    setDraft(draftFor(mode, item));
    setMilestone(null);
    setTaskPage(1);
    setMilestonePage(1);
    setError("");
  };

  ProductivityProjects.propTypes = { mode: PropTypes.oneOf(["projects", "goals"]).isRequired };
  const change = (field, value) => setDraft((current) => ({ ...current, [field]: value }));
  const changeMilestone = (field, value) => setMilestone((current) => ({ ...current, [field]: value }));
  const mutate = async (method, url, body) => {
    setBusy(true);
    setError("");
    try {
      await getCsrfToken();
      const signature = JSON.stringify({ url, body });
      if (method === "post" && createKey.current?.signature !== signature) {
        createKey.current = { signature, key: crypto.randomUUID() };
      }
      const { data } = await api.request({
        method, url, data: body, params: { tenantId: selectedTenantId },
        ...(method === "post" ? { headers: { "Idempotency-Key": createKey.current.key } } : {}),
      });
      createKey.current = null;
      setReload((value) => value + 1);
      return data;
    } catch (failure) {
      setError(failure.response?.data?.code === "PRODUCTIVITY_VERSION_CONFLICT" ? "conflict" : "save");
      return null;
    } finally {
      setBusy(false);
    }
  };
  const submit = async (event) => {
    event.preventDefault();
    const body = mode === "projects" ? {
      name: draft.name, description: draft.description, status: draft.status, priority: draft.priority,
      startDate: draft.startDate || null, dueDate: draft.dueDate || null,
      tags: draft.tags.split(",").map((tag) => tag.trim()).filter(Boolean), area: draft.area,
    } : {
      title: draft.title, description: draft.description, category: draft.category,
      startDate: draft.startDate || null, targetDate: draft.targetDate || null,
      status: draft.status, measurement: draft.measurement,
      ...(draft.measurement === "binary" ? { achieved: draft.achieved } : {}),
      ...(draft.measurement === "numeric" ? {
        initialValue: draft.initialValue === "" ? null : Number(draft.initialValue),
        targetValue: draft.targetValue === "" ? null : Number(draft.targetValue),
        currentValue: draft.currentValue === "" ? null : Number(draft.currentValue), unit: draft.unit,
      } : {}),
      ...(!selected?.id || draft.projectId !== (selected.projectId || "") ? { projectId: draft.projectId || null } : {}),
    };
    const currentId = selected?.id;
    const result = await mutate(currentId ? "patch" : "post", currentId ? `${path}/${currentId}` : path, {
      ...body, ...(currentId ? { version: selected.version } : {}),
    });
    if (result && selectedRef.current === currentId) open(result);
  };
  const submitMilestone = async (event) => {
    event.preventDefault();
    const projectId = selected.id;
    const result = await mutate(milestone.id ? "patch" : "post", milestone.id
      ? `/life/v1/productivity/milestones/${milestone.id}` : `${path}/${projectId}/milestones`, {
      name: milestone.name, description: milestone.description, targetDate: milestone.targetDate || null,
      status: milestone.status, order: Number(milestone.order),
      ...(!milestone.id || milestone.goalId !== milestone.initialGoalId ? { goalId: milestone.goalId || null } : {}),
      ...(milestone.id ? { version: milestone.version } : {}),
    });
    if (result && selectedRef.current === projectId) setMilestone(null);
  };
  const pages = (current, setCurrent, hasMore) => <div className="productivity-actions">
    <Button disabled={current === 1} onClick={() => setCurrent((value) => value - 1)} variant="secondary">{text.previous}</Button>
    <span>{text.page} {current}</span>
    <Button disabled={!hasMore} onClick={() => setCurrent((value) => value + 1)} variant="secondary">{text.next}</Button>
  </div>;
  const projectOptions = [{ value: "", label: text.noProject }, ...projectChoices.map((item) => ({ value: item.id, label: item.name }))];
  if (draft?.projectId && !projectOptions.some((item) => item.value === draft.projectId)) {
    projectOptions.push({ value: draft.projectId, label: `${text.project} (${text.archived})` });
  }

  return <>
    {error && <p className="life-inline-error" role="alert">{error === "conflict" ? text.conflict : text.error}</p>}
    <div className="productivity-actions">
      <Button onClick={() => { selectedRef.current = undefined; setSelected({}); setDraft(emptyDraft(mode)); setMilestone(null); }}>{mode === "projects" ? text.newProject : text.newGoal}</Button>
      <Button onClick={() => { setArchived(!archived); setPage(1); close(); }} variant="secondary">{archived ? text.activeOnly : text.archived}</Button>
    </div>
    <div className="productivity-layout">
      <WidgetCard module="productivity" title={text[mode]}>
        {loading ? <p role="status">{text.loading}</p> : list.items.length === 0 ? <p>{text.empty}</p> : <ul className="productivity-list">
          {list.items.map((item) => <li key={item.id}><button className="productivity-task" onClick={() => open(item)} type="button">
            <strong>{item.name || item.title}</strong><span>{text.statuses[item.status]}</span>
            <span>{text.progress}: {percent(mode === "projects" ? item.metrics.progressPercent : item.progress.percent, text.unavailable)}</span>
            {mode === "projects" && <span>{text.open}: {item.metrics.open}</span>}
          </button></li>)}
        </ul>}
        {pages(page, setPage, list.hasMore)}
      </WidgetCard>
      {selected && draft && <WidgetCard module="productivity" title={selected.id ? (selected.name || selected.title) : (mode === "projects" ? text.newProject : text.newGoal)}>
        {selected.id && (mode === "projects" ? <div>
          <p>{text.metrics}</p><p>{text.total}: {selected.metrics.total} · {text.done}: {selected.metrics.completed} · {text.open}: {selected.metrics.open} · {text.blocked}: {selected.metrics.blocked}</p>
          <p>{text.estimate}: {selected.metrics.estimatedMinutes ?? text.unavailable} · {text.unestimated}: {selected.metrics.unestimatedTasks} · {text.actual}: {selected.metrics.actualMinutes ?? text.unavailable}</p>
          <p>{text.activity}: {selected.metrics.lastActivity ? new Date(selected.metrics.lastActivity).toLocaleString() : text.unavailable}</p>
        </div> : <div>
          <p>{text.progress}: {percent(selected.progress.percent, text.unavailable)} · {text.remaining}: {selected.progress.remaining ?? text.unavailable} {selected.unit}</p>
          {selected.progress.remainingDays != null && <p>{text.due}: {selected.targetDate} · {selected.progress.remainingDays} {text.days}</p>}
          <h3>{text.history}</h3><ul>{selected.events.map((item, index) => <li key={`${item.at}-${index}`}>{new Date(item.at).toLocaleString()} · {item.type}{item.currentValue != null ? ` · ${item.currentValue} ${selected.unit}` : ""}</li>)}</ul>
        </div>)}
        <form className="productivity-form" onSubmit={submit}>
          <TextField label={mode === "projects" ? text.name : text.title} maxLength={200} onChange={(event) => change(mode === "projects" ? "name" : "title", event.target.value)} required value={mode === "projects" ? draft.name : draft.title} />
          <TextField label={text.description} maxLength={5000} onChange={(event) => change("description", event.target.value)} value={draft.description} />
          <SelectField label={text.status} onChange={(event) => change("status", event.target.value)} options={options(text.statuses).filter((item) => mode === "projects" || item.value !== "paused")} value={draft.status} />
          <TextField label={text.start} onChange={(event) => change("startDate", event.target.value)} type="date" value={draft.startDate} />
          <TextField label={text.due} onChange={(event) => change(mode === "projects" ? "dueDate" : "targetDate", event.target.value)} type="date" value={mode === "projects" ? draft.dueDate : draft.targetDate} />
          {mode === "projects" ? <>
            <SelectField label={text.priority} onChange={(event) => change("priority", event.target.value)} options={options(text.priorities)} value={draft.priority} />
            <TextField label={text.tags} onChange={(event) => change("tags", event.target.value)} value={draft.tags} />
            <TextField label={text.area} maxLength={100} onChange={(event) => change("area", event.target.value)} value={draft.area} />
          </> : <>
            <TextField label={text.category} maxLength={100} onChange={(event) => change("category", event.target.value)} value={draft.category} />
            <SelectField disabled={Boolean(selected.id)} label={text.measurement} onChange={(event) => change("measurement", event.target.value)} options={options(text.measurements)} value={draft.measurement} />
            {draft.measurement === "binary" && <label><input checked={draft.achieved} onChange={(event) => change("achieved", event.target.checked)} type="checkbox" /> {text.achieved}</label>}
            {draft.measurement === "numeric" && <>{["initialValue", "targetValue", "currentValue"].map((field) => <TextField key={field} label={text[{ initialValue: "initial", targetValue: "target", currentValue: "current" }[field]]} onChange={(event) => change(field, event.target.value)} step="any" type="number" value={draft[field]} />)}
              <TextField label={text.unit} maxLength={100} onChange={(event) => change("unit", event.target.value)} value={draft.unit} />
            </>}
            <SelectField label={text.project} onChange={(event) => change("projectId", event.target.value)} options={projectOptions} value={draft.projectId} />
            {projectsMore && <Button onClick={() => setProjectChoicesPage((value) => value + 1)} variant="secondary">{text.moreProjects}</Button>}
          </>}
          <div className="productivity-actions"><Button disabled={busy} type="submit">{selected.id ? text.save : text.create}</Button><Button onClick={close} variant="ghost">{text.cancel}</Button></div>
        </form>
        {mode === "projects" && selected.id && <>
          <div className="productivity-subtasks"><h3>{text.milestones}</h3>
            {milestones.items.length ? <ul>{milestones.items.map((item) => <li key={item.id}>{item.targetDate || "—"} · {item.name} · {text.milestoneStatuses[item.status]} <Button onClick={() => setMilestone(milestoneDraft(item))} variant="secondary">{text.editMilestone}</Button></li>)}</ul> : <p>{text.noItems}</p>}
            {pages(milestonePage, setMilestonePage, milestones.hasMore)}
            <Button disabled={selected.status === "archived"} onClick={() => setMilestone(milestoneDraft())} variant="secondary">{text.addMilestone}</Button>
            {milestone && <form className="productivity-form" onSubmit={submitMilestone}>
              <TextField label={text.name} maxLength={200} onChange={(event) => changeMilestone("name", event.target.value)} required value={milestone.name} />
              <TextField label={text.description} maxLength={5000} onChange={(event) => changeMilestone("description", event.target.value)} value={milestone.description} />
              <TextField label={text.due} onChange={(event) => changeMilestone("targetDate", event.target.value)} type="date" value={milestone.targetDate} />
              <SelectField label={text.status} onChange={(event) => changeMilestone("status", event.target.value)} options={options(text.milestoneStatuses)} value={milestone.status} />
              <TextField label={text.order} onChange={(event) => changeMilestone("order", event.target.value)} type="number" value={milestone.order} />
              <SelectField label={text.goal} onChange={(event) => changeMilestone("goalId", event.target.value)} options={[
                { value: "", label: text.noGoal },
                ...goalChoices.map((item) => ({ value: item.id, label: item.title })),
                ...(milestone.goalId && !goalChoices.some((item) => item.id === milestone.goalId) ? [{ value: milestone.goalId, label: text.goal }] : []),
              ]} value={milestone.goalId} />
              {goalsMore && <Button onClick={() => setGoalChoicesPage((value) => value + 1)} variant="secondary">{text.moreGoals}</Button>}
              <div className="productivity-actions"><Button disabled={busy} type="submit">{text.save}</Button><Button onClick={() => setMilestone(null)} variant="ghost">{text.cancel}</Button></div>
            </form>}
          </div>
          <div className="productivity-subtasks"><h3>{text.tasks}</h3>
            {tasks.items.length ? <ul>{tasks.items.map((item) => <li key={item.id}>{item.title} · {item.status}{item.dueDate ? ` · ${item.dueDate}` : ""}</li>)}</ul> : <p>{text.noItems}</p>}
            {pages(taskPage, setTaskPage, tasks.hasMore)}
          </div>
        </>}
      </WidgetCard>}
    </div>
  </>;
};
