import { useEffect, useState } from "react";
import i18next from "i18next";
import PropTypes from "prop-types";
import { api } from "../../services/api.js";
import { TextField, WidgetCard } from "../components/index.js";
import { useLife } from "../LifeProvider.jsx";
import { DEFAULT_TIME_ZONE, getDateKey, shiftDateKey } from "../overview/data/dates.js";

const words = {
  en: {
    title: "Statistics", from: "From", to: "Until", loading: "Loading statistics…",
    error: "Statistics could not be loaded. Check the dates (maximum 366 days) and try again.",
    empty: "No data for this period.", totals: "Tasks and projects", time: "Time",
    open: "Open", completed: "Completed", progress: "In progress", blocked: "Blocked", overdue: "Overdue and open",
    today: "Planned today", period: "Completed in period", occurrences: "Recurring occurrences completed in period",
    projects: "Active projects", milestones: "Completed milestones", goals: "Goals in progress",
    estimated: "Known estimates", missing: "Tasks without an estimate", planned: "Planned", actual: "Actual",
    capacity: "This week's capacity", remaining: "Indicative remaining capacity", unknown: "Not available",
    states: "Tasks by status", inbox: "Inbox", todo: "To do", cancelled: "Cancelled",
    weekly: "Completed by ISO week", monthly: "Completed by month", byProject: "Completions by project (top 5)",
    projectTime: "Actual time by project (top 5)", goalProgress: "Goal progress (first 5)",
    more: "More items are available in the module.", noName: "Project unavailable",
    insights: "Insights", noInsights: "No insights with the available data.",
    overdueRule: "Open tasks with a due date before today", blockedRule: "Tasks currently blocked",
    inactiveRule: "Active projects without a project or linked-task update in the last 30 days",
    milestoneRule: "Planned milestones due today or within seven days", goalRule: "Active or planned goals due today or within seven days",
    capacityRule: "This week's planned minutes exceed configured capacity",
    differenceRule: "Paired actual vs estimate differs by at least 30 minutes and 25% of estimate",
    explanation: "Snapshot totals include all your non-archived tasks, including subtasks. Completion rate = completed / total. Completion history counts currently completed tasks by their latest completion date; reopened or archived tasks are excluded. Recurring occurrences are counted separately.",
    timeExplanation: "Period time sums active entries and non-cancelled blocks by their start date; overlapping entries are added separately. Estimates are current task values. Paired comparison includes only tasks with both an estimate and period time. Capacity compares this week's planned time only.",
    paired: "Comparable tasks", difference: "Actual minus estimated", rate: "Task completion rate",
    until: "Showing up to five items per insight.", min: "min",
  },
  it: {
    title: "Statistiche", from: "Dal", to: "Al", loading: "Caricamento statistiche…",
    error: "Impossibile caricare le statistiche. Controlla le date (massimo 366 giorni) e riprova.",
    empty: "Nessun dato nel periodo.", totals: "Attività e progetti", time: "Tempo",
    open: "Aperte", completed: "Completate", progress: "In corso", blocked: "Bloccate", overdue: "Scadute e aperte",
    today: "Pianificate oggi", period: "Completate nel periodo", occurrences: "Occorrenze ricorrenti completate nel periodo",
    projects: "Progetti attivi", milestones: "Milestone completate", goals: "Obiettivi in corso",
    estimated: "Stime note", missing: "Attività senza stima", planned: "Pianificato", actual: "Effettivo",
    capacity: "Capacità della settimana", remaining: "Capacità residua indicativa", unknown: "Non disponibile",
    states: "Attività per stato", inbox: "Inbox", todo: "Da fare", cancelled: "Annullate",
    weekly: "Completate per settimana ISO", monthly: "Completate per mese", byProject: "Completamenti per progetto (primi 5)",
    projectTime: "Tempo effettivo per progetto (primi 5)", goalProgress: "Avanzamento obiettivi (primi 5)",
    more: "Altri elementi sono disponibili nel modulo.", noName: "Progetto non disponibile",
    insights: "Indicazioni", noInsights: "Nessuna indicazione con i dati disponibili.",
    overdueRule: "Attività aperte con scadenza precedente a oggi", blockedRule: "Attività attualmente bloccate",
    inactiveRule: "Progetti attivi senza aggiornamenti del progetto o delle attività collegate da 30 giorni",
    milestoneRule: "Milestone pianificate con scadenza oggi o entro sette giorni", goalRule: "Obiettivi attivi o pianificati con scadenza oggi o entro sette giorni",
    capacityRule: "I minuti pianificati questa settimana superano la capacità configurata",
    differenceRule: "La differenza fra tempo effettivo e stima confrontabili è almeno 30 minuti e il 25% della stima",
    explanation: "I totali correnti includono tutte le tue attività non archiviate, comprese le sottoattività. Tasso = completate / totale. Lo storico conta le attività attualmente completate per ultima data di completamento; riaperte e archiviate sono escluse. Le occorrenze ricorrenti sono contate separatamente.",
    timeExplanation: "Il tempo del periodo somma registrazioni attive e blocchi non annullati per data iniziale; le registrazioni sovrapposte sono sommate separatamente. Le stime sono i valori correnti delle attività. Il confronto include solo attività con stima e tempo nel periodo. La capacità considera soltanto il tempo pianificato della settimana.",
    paired: "Attività confrontabili", difference: "Effettivo meno stimato", rate: "Tasso di completamento",
    until: "Mostrati al massimo cinque elementi per indicazione.", min: "min",
  },
};

const Metric = ({ label, value }) => <li><span>{label}: </span><strong>{value}</strong></li>;
const Series = ({ title, items, render, empty }) => (
  <div><h3>{title}</h3>{items.length ? <ul>{items.map(render)}</ul> : <p>{empty}</p>}</div>
);
Metric.propTypes = { label: PropTypes.string.isRequired, value: PropTypes.node };
Series.propTypes = {
  title: PropTypes.string.isRequired, items: PropTypes.array.isRequired,
  render: PropTypes.func.isRequired, empty: PropTypes.string.isRequired,
};

export const ProductivityStatistics = () => {
  const { selectedTenantId } = useLife();
  const text = i18next.language?.startsWith("it") ? words.it : words.en;
  const [settings, setSettings] = useState(null);
  const [range, setRange] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setSettings(null);
    setRange(null);
    setData(null);
    setError(false);
    api.get("/life/v1/productivity/settings", { params: { tenantId: selectedTenantId }, signal: controller.signal })
      .then(({ data: result }) => {
        const timezone = result.timezone || DEFAULT_TIME_ZONE;
        const today = getDateKey(new Date(), timezone);
        setSettings({ timezone, today });
        setRange({ from: shiftDateKey(today, -29), to: today });
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [selectedTenantId]);

  useEffect(() => {
    if (!settings || !range) return undefined;
    const controller = new AbortController();
    setData(null);
    setError(false);
    api.get("/life/v1/productivity/analytics", {
      params: { tenantId: selectedTenantId, ...range, ...settings }, signal: controller.signal,
    }).then(({ data: result }) => setData(result))
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [selectedTenantId, settings, range]);

  const duration = (value) => value == null ? text.unknown : `${value} ${text.min}`;
  const percentage = (value) => value == null ? text.unknown : `${Math.round(value * 10) / 10}%`;
  const insightGroups = data ? [
    [text.overdueRule, data.insights.overdue], [text.blockedRule, data.insights.blocked],
    [text.inactiveRule, data.insights.inactiveProjects], [text.milestoneRule, data.insights.upcomingMilestones],
    [text.goalRule, data.insights.upcomingGoals],
  ].filter(([, items]) => items.length) : [];

  return (
    <section aria-label={text.title} className="productivity-form">
      {range && <div className="productivity-filters">
        <TextField label={text.from} onChange={(event) => setRange({ ...range, from: event.target.value })} type="date" value={range.from} />
        <TextField label={text.to} onChange={(event) => setRange({ ...range, to: event.target.value })} type="date" value={range.to} />
      </div>}
      {settings && <p>{settings.timezone} · {settings.today}</p>}
      {error ? <p className="life-inline-error" role="alert">{text.error}</p> : !data ? <p role="status">{text.loading}</p> : <>
        <p>{text.explanation}</p>
        <div className="productivity-layout">
          <WidgetCard module="productivity" title={text.totals}>
            <ul>
              <Metric label={text.open} value={data.tasks.open} /><Metric label={text.completed} value={data.tasks.completed} />
              <Metric label={text.progress} value={data.tasks.inProgress} /><Metric label={text.blocked} value={data.tasks.blocked} />
              <Metric label={text.overdue} value={data.tasks.overdue} /><Metric label={text.today} value={data.tasks.plannedToday} />
              <Metric label={text.period} value={data.tasks.completedInPeriod} /><Metric label={text.occurrences} value={data.tasks.completedOccurrencesInPeriod} />
              <Metric label={text.rate} value={percentage(data.tasks.completionPercent)} /><Metric label={text.projects} value={data.projects.active} />
              <Metric label={text.milestones} value={data.milestones.completed} /><Metric label={text.goals} value={data.goals.inProgress} />
            </ul>
          </WidgetCard>
          <WidgetCard module="productivity" title={text.time}>
            <ul>
              <Metric label={text.estimated} value={data.tasks.estimatedCount ? duration(data.tasks.estimatedMinutes) : text.unknown} />
              <Metric label={text.missing} value={data.tasks.withoutEstimate} />
              <Metric label={text.planned} value={duration(data.time.plannedMinutes)} />
              <Metric label={text.actual} value={data.time.actualEntryCount ? duration(data.time.actualMinutes) : text.unknown} />
              <Metric label={text.paired} value={data.time.paired.pairedTasks} />
              <Metric label={text.difference} value={duration(data.time.paired.differenceMinutes)} />
              <Metric label={text.capacity} value={duration(data.time.week.capacityMinutes)} />
              <Metric label={text.remaining} value={duration(data.time.week.remainingMinutes)} />
            </ul><p>{text.timeExplanation}</p>
          </WidgetCard>
          <WidgetCard module="productivity" title={text.states}>
            <ul>{["inbox", "todo", "inProgress", "blocked", "completed", "cancelled"].map((key) => (
              <Metric key={key} label={text[key === "inProgress" ? "progress" : key]} value={data.tasks[key]} />
            ))}</ul>
          </WidgetCard>
          <WidgetCard module="productivity" title={text.title}>
            <Series title={text.weekly} items={data.completedByWeek} empty={text.empty} render={(item) => <li key={item.period}>{item.period}: {item.count}</li>} />
            <Series title={text.monthly} items={data.completedByMonth} empty={text.empty} render={(item) => <li key={item.period}>{item.period}: {item.count}</li>} />
            <Series title={text.byProject} items={data.completionsByProject} empty={text.empty} render={(item) => <li key={item.projectId}>{item.name || text.noName}: {item.count}</li>} />
            <Series title={text.projectTime} items={data.time.byProject} empty={text.empty} render={(item) => <li key={item.projectId}>{item.name || text.noName}: {duration(item.minutes)}</li>} />
            <Series title={text.goalProgress} items={data.goals.items} empty={text.empty} render={(item) => <li key={item.id}>{item.title}: {percentage(item.progress.percent)}</li>} />
            {data.goals.hasMore && <p>{text.more}</p>}
          </WidgetCard>
          <WidgetCard module="productivity" title={text.insights}>
            {!insightGroups.length && !data.insights.overCapacity && !data.insights.significantTimeDifference && <p>{text.noInsights}</p>}
            {insightGroups.map(([rule, items]) => <Series key={rule} title={rule} items={items} empty={text.empty} render={(item) => <li key={item.id}>{item.title}{item.date ? ` · ${item.date}` : ""}</li>} />)}
            {data.insights.overCapacity && <p>{text.capacityRule}</p>}
            {data.insights.significantTimeDifference && <p>{text.differenceRule}: {duration(data.time.paired.differenceMinutes)}</p>}
            {insightGroups.length > 0 && <p>{text.until}</p>}
          </WidgetCard>
        </div>
      </>}
    </section>
  );
};
