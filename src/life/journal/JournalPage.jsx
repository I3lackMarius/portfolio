import { useEffect, useMemo, useState } from "react";
import i18next from "i18next";
import { api, getCsrfToken } from "../../services/api.js";
import {
  Button,
  ModuleTheme,
  SelectField,
  StatusBadge,
  TextField,
  WidgetCard,
} from "../components/index.js";
import { useLife } from "../LifeProvider.jsx";
import { DEFAULT_TIME_ZONE, getDateKey } from "../overview/data/dates.js";
import "./JournalPage.css";

const EMPTY_WELLBEING = Object.freeze({
  sleepHours: null,
  waterLiters: null,
  steps: null,
  workoutMinutes: null,
  energy: null,
});

const EMPTY_REFLECTIONS = Object.freeze({
  success: "",
  difficulty: "",
  lesson: "",
  gratitude: "",
  tomorrowFocus: "",
});

const EMPTY_STORY = Object.freeze({
  whatHappened: "",
  howIFelt: "",
  thoughtToKeep: "",
});

const DEFAULT_TARGETS = Object.freeze({
  sleepHours: 8,
  waterLiters: 2,
  steps: 8000,
  workoutMinutes: 30,
});

const MOODS = [
  "neutral",
  "stressed",
  "worried",
  "angry",
  "demotivated",
  "focused",
  "motivated",
  "excited",
  "sick",
  "tired",
  "relaxed",
];

const GUIDED_FIELDS = [
  ["reflections", "success"],
  ["reflections", "difficulty"],
  ["reflections", "lesson"],
  ["reflections", "gratitude"],
  ["reflections", "tomorrowFocus"],
  ["story", "whatHappened"],
  ["story", "howIFelt"],
  ["story", "thoughtToKeep"],
];

const messages = {
  en: {
    title: "Daily journal",
    intro: "A private place to reflect, track your wellbeing, and keep the moments that matter.",
    today: "Today",
    date: "Journal date",
    loading: "Loading your journal…",
    unavailable: "The journal could not be loaded. Please try again.",
    noEntry: "No entry saved for this day. Your notes stay on this device until you save.",
    unsaved: "You have unsaved changes.",
    save: "Save draft",
    saving: "Saving…",
    saved: "Draft saved.",
    complete: "Complete day",
    completed: "Day completed",
    reopen: "Reopen day",
    statusDraft: "Draft",
    statusCompleted: "Completed",
    fullMode: "Full editor",
    guidedMode: "Guided flow",
    mode: "Writing mode",
    previous: "Previous",
    next: "Next",
    step: "Step",
    reflections: "Reflection",
    story: "A moment to remember",
    mood: "How are you feeling?",
    habitsToday: "Today's habits",
    noHabits: "Add personal habits to track them here.",
    habitValueYes: "Done",
    habitValueNo: "Not done",
    habitValueSkipped: "Skipped",
    habitValueUnset: "Not set",
    habitsLoading: "Habits could not be loaded.",
    habitName: "Habit name",
    frequencyPerWeek: "Days per week",
    addHabit: "Add habit",
    addHabitTitle: "Manage habits",
    activeHabits: "Active habits",
    archivedHabits: "Archived habits",
    archiveHabit: "Archive",
    restoreHabit: "Restore",
    editHabit: "Edit",
    saveHabit: "Save",
    cancel: "Cancel",
    moveUp: "Move up",
    moveDown: "Move down",
    noArchivedHabits: "No archived habits.",
    habitSaved: "Habit saved.",
    habitConflict: "Habits changed in another session. Reload them and try again.",
    habitNameConflict: "An active habit already uses this name.",
    habitLimit: "You can have up to 20 active habits.",
    statistics: "Wellbeing and habit statistics",
    statisticsPeriod: "Period",
    daysWithEntry: "Days with an entry",
    completedEntries: "Completed days",
    averages: "Wellbeing averages",
    goals: "Goal progress",
    daysMet: "Days met",
    daysWithData: "Days tracked",
    moods: "Mood distribution",
    habitProgress: "Habit progress",
    noStatistics: "No saved entries in this period.",
    targetSleep: "Sleep goal (hours)",
    targetWater: "Water goal (liters)",
    targetSteps: "Steps goal",
    targetWorkout: "Movement goal (minutes)",
    averageSleep: "Average sleep",
    averageWater: "Average water",
    averageSteps: "Average steps",
    averageWorkout: "Average movement",
    averageEnergy: "Average energy",
    noTarget: "No target",
    habitDone: "Done",
    habitNotDone: "Not done",
    habitSkipped: "Skipped",
    rate: "Completion",
    targetOptional: "Leave blank to turn a target off.",
    wellbeing: "Wellbeing",
    healthNotes: "Health notes",
    notes: "Additional notes",
    success: "What went well today?",
    difficulty: "What felt difficult?",
    lesson: "What did you learn?",
    gratitude: "What are you grateful for?",
    tomorrowFocus: "What would you like to focus on tomorrow?",
    whatHappened: "What happened?",
    howIFelt: "How did it make you feel?",
    thoughtToKeep: "What thought would you like to keep?",
    sleepHours: "Sleep (hours)",
    waterLiters: "Water (liters)",
    steps: "Steps",
    workoutMinutes: "Movement (minutes)",
    energy: "Energy (1–10)",
    calendar: "Calendar",
    month: "Month",
    history: "Recent entries",
    search: "Search your journal",
    searchPlaceholder: "Search at least two characters",
    searchButton: "Search",
    noResults: "No matching entries.",
    noHistory: "No saved entries yet.",
    settings: "Journal settings",
    timezone: "Timezone (IANA)",
    saveSettings: "Save settings",
    settingsSaved: "Settings saved.",
    versionConflict: "This entry changed in another session. Reload it before saving again.",
    confirmHealthReplacement: "Replace values previously recorded in Health or derived from workouts?",
    invalidInput: "Check the date, timezone, and wellbeing values.",
    sessionExpired: "Your session has expired. Sign in again to continue.",
    searchFailed: "Search could not be completed.",
    workspaceUnavailable: "Choose an active workspace to use your journal.",
  },
  it: {
    title: "Diario quotidiano",
    intro: "Uno spazio privato per riflettere, seguire il benessere e conservare i momenti importanti.",
    today: "Oggi",
    date: "Data del diario",
    loading: "Caricamento del diario…",
    unavailable: "Impossibile caricare il diario. Riprova.",
    noEntry: "Nessuna voce salvata per questo giorno. Le note restano in questa sessione finché non le salvi.",
    unsaved: "Ci sono modifiche non salvate.",
    save: "Salva bozza",
    saving: "Salvataggio…",
    saved: "Bozza salvata.",
    complete: "Completa la giornata",
    completed: "Giornata completata",
    reopen: "Riapri la giornata",
    statusDraft: "Bozza",
    statusCompleted: "Completata",
    fullMode: "Editor completo",
    guidedMode: "Percorso guidato",
    mode: "Modalità di scrittura",
    previous: "Indietro",
    next: "Avanti",
    step: "Passaggio",
    reflections: "Riflessione",
    story: "Un momento da ricordare",
    mood: "Come ti senti?",
    habitsToday: "Abitudini di oggi",
    noHabits: "Aggiungi abitudini personali per seguirle qui.",
    habitValueYes: "Fatto",
    habitValueNo: "Non fatto",
    habitValueSkipped: "Saltato",
    habitValueUnset: "Non impostato",
    habitsLoading: "Impossibile caricare le abitudini.",
    habitName: "Nome abitudine",
    frequencyPerWeek: "Giorni a settimana",
    addHabit: "Aggiungi abitudine",
    addHabitTitle: "Gestisci abitudini",
    activeHabits: "Abitudini attive",
    archivedHabits: "Abitudini archiviate",
    archiveHabit: "Archivia",
    restoreHabit: "Ripristina",
    editHabit: "Modifica",
    saveHabit: "Salva",
    cancel: "Annulla",
    moveUp: "Sposta su",
    moveDown: "Sposta giù",
    noArchivedHabits: "Nessuna abitudine archiviata.",
    habitSaved: "Abitudine salvata.",
    habitConflict: "Le abitudini sono cambiate in un'altra sessione. Ricaricale e riprova.",
    habitNameConflict: "Un'abitudine attiva usa già questo nome.",
    habitLimit: "Puoi avere fino a 20 abitudini attive.",
    statistics: "Statistiche di benessere e abitudini",
    statisticsPeriod: "Periodo",
    daysWithEntry: "Giorni con una voce",
    completedEntries: "Giornate completate",
    averages: "Medie del benessere",
    goals: "Progressi degli obiettivi",
    daysMet: "Giorni raggiunti",
    daysWithData: "Giorni tracciati",
    moods: "Distribuzione dell'umore",
    habitProgress: "Progressi delle abitudini",
    noStatistics: "Nessuna voce salvata in questo periodo.",
    targetSleep: "Obiettivo sonno (ore)",
    targetWater: "Obiettivo acqua (litri)",
    targetSteps: "Obiettivo passi",
    targetWorkout: "Obiettivo movimento (minuti)",
    averageSleep: "Sonno medio",
    averageWater: "Acqua media",
    averageSteps: "Passi medi",
    averageWorkout: "Movimento medio",
    averageEnergy: "Energia media",
    noTarget: "Nessun obiettivo",
    habitDone: "Fatto",
    habitNotDone: "Non fatto",
    habitSkipped: "Saltato",
    rate: "Completamento",
    targetOptional: "Lascia vuoto per disattivare un obiettivo.",
    wellbeing: "Benessere",
    healthNotes: "Note sulla salute",
    notes: "Note aggiuntive",
    success: "Cosa è andato bene oggi?",
    difficulty: "Cosa è stato difficile?",
    lesson: "Cosa hai imparato?",
    gratitude: "Per cosa provi gratitudine?",
    tomorrowFocus: "Su cosa vuoi concentrarti domani?",
    whatHappened: "Cosa è successo?",
    howIFelt: "Come ti ha fatto sentire?",
    thoughtToKeep: "Quale pensiero vuoi conservare?",
    sleepHours: "Sonno (ore)",
    waterLiters: "Acqua (litri)",
    steps: "Passi",
    workoutMinutes: "Movimento (minuti)",
    energy: "Energia (1–10)",
    calendar: "Calendario",
    month: "Mese",
    history: "Voci recenti",
    search: "Cerca nel diario",
    searchPlaceholder: "Cerca almeno due caratteri",
    searchButton: "Cerca",
    noResults: "Nessuna voce corrispondente.",
    noHistory: "Non ci sono ancora voci salvate.",
    settings: "Impostazioni diario",
    timezone: "Fuso orario (IANA)",
    saveSettings: "Salva impostazioni",
    settingsSaved: "Impostazioni salvate.",
    versionConflict: "Questa voce è cambiata in un'altra sessione. Ricaricala prima di salvare.",
    confirmHealthReplacement: "Sostituire valori inseriti in Salute o derivati dagli allenamenti?",
    invalidInput: "Controlla data, fuso orario e valori del benessere.",
    sessionExpired: "La sessione è scaduta. Accedi di nuovo per continuare.",
    searchFailed: "Impossibile completare la ricerca.",
    workspaceUnavailable: "Scegli uno spazio di lavoro attivo per usare il diario.",
  },
};

const getMessages = () =>
  i18next.language?.startsWith("it") ? messages.it : messages.en;

const createEmptyEntry = (timezone) => ({
  timezone,
  habitResponses: [],
  wellbeing: { ...EMPTY_WELLBEING },
  mood: [],
  reflections: { ...EMPTY_REFLECTIONS },
  story: { ...EMPTY_STORY },
  healthNotes: "",
  notes: "",
});

const getEntryError = (error, text) => {
  if (error.response?.status === 401) return text.sessionExpired;
  if (error.response?.status === 409) return text.versionConflict;
  if (error.response?.status === 400) return text.invalidInput;
  return text.unavailable;
};

const getHabitError = (error, text) => {
  const code = error.response?.data?.code;
  if (code === "JOURNAL_HABIT_NAME_CONFLICT") return text.habitNameConflict;
  if (code === "JOURNAL_HABIT_LIMIT_REACHED") return text.habitLimit;
  if (error.response?.status === 409) return text.habitConflict;
  if (error.response?.status === 401) return text.sessionExpired;
  if (error.response?.status === 400) return text.invalidInput;
  return text.habitsLoading;
};

const formatJournalDate = (date, locale) =>
  new Intl.DateTimeFormat(locale, {
    dateStyle: "full",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00.000Z`));

const getCalendarCells = (month) => {
  const [year, monthNumber] = month.split("-").map(Number);
  const firstDay = new Date(Date.UTC(year, monthNumber - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const leadingDays = (firstDay.getUTCDay() + 6) % 7;
  const totalCells = Math.ceil((leadingDays + daysInMonth) / 7) * 7;
  return Array.from({ length: totalCells }, (_, index) => {
    const day = index - leadingDays + 1;
    return day > 0 && day <= daysInMonth
      ? `${month}-${String(day).padStart(2, "0")}`
      : null;
  });
};

export const JournalPage = () => {
  const { selectedTenantId } = useLife();
  const text = getMessages();
  const locale = i18next.language?.startsWith("it") ? "it-IT" : "en-GB";
  const [settings, setSettings] = useState({
    tenantId: "",
    timezone: DEFAULT_TIME_ZONE,
    version: 0,
  });
  const [settingsTimezone, setSettingsTimezone] = useState(DEFAULT_TIME_ZONE);
  const [settingsTargets, setSettingsTargets] = useState({
    ...DEFAULT_TARGETS,
  });
  const [settingsMessage, setSettingsMessage] = useState("");
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [selectedDate, setSelectedDate] = useState(
    getDateKey(new Date(), DEFAULT_TIME_ZONE),
  );
  const [entryData, setEntryData] = useState({
    key: "",
    loading: true,
    entry: null,
    content: createEmptyEntry(DEFAULT_TIME_ZONE),
    error: "",
    message: "",
    busy: false,
    dirty: false,
  });
  const [mode, setMode] = useState("full");
  const [guidedStep, setGuidedStep] = useState(0);
  const [historyData, setHistoryData] = useState({ tenantId: "", entries: [] });
  const [calendarData, setCalendarData] = useState({ key: "", entries: [] });
  const [statisticsData, setStatisticsData] = useState({ key: "", data: null, error: "" });
  const [statisticsReloadKey, setStatisticsReloadKey] = useState(0);
  const [habitData, setHabitData] = useState({ tenantId: "", habits: [], version: 0 });
  const [habitLoading, setHabitLoading] = useState(false);
  const [habitError, setHabitError] = useState("");
  const [habitBusy, setHabitBusy] = useState(false);
  const [habitMessage, setHabitMessage] = useState("");
  const [habitName, setHabitName] = useState("");
  const [habitFrequency, setHabitFrequency] = useState(7);
  const [editingHabitId, setEditingHabitId] = useState("");
  const [editingHabitName, setEditingHabitName] = useState("");
  const [editingHabitFrequency, setEditingHabitFrequency] = useState(7);
  const [searchText, setSearchText] = useState("");
  const [searchResults, setSearchResults] = useState(null);
  const [searchError, setSearchError] = useState("");
  const [searchBusy, setSearchBusy] = useState(false);
  const visibleSearchResults =
    searchResults?.tenantId === selectedTenantId
      ? searchResults.entries
      : null;

  const timezone =
    settings.tenantId === selectedTenantId
      ? settings.timezone
      : DEFAULT_TIME_ZONE;
  const visibleSettingsTimezone =
    settings.tenantId === selectedTenantId
      ? settingsTimezone
      : DEFAULT_TIME_ZONE;
  const visibleSettingsTargets =
    settings.tenantId === selectedTenantId
      ? settingsTargets
      : DEFAULT_TARGETS;
  const entryKey = `${selectedTenantId}:${selectedDate}`;
  const currentEntry =
    entryData.key === entryKey
      ? entryData
      : {
          key: entryKey,
          loading: true,
          entry: null,
          content: createEmptyEntry(timezone),
          error: "",
          message: "",
          busy: false,
          dirty: false,
        };
  const currentMonth = selectedDate.slice(0, 7);
  const calendarKey = `${selectedTenantId}:${currentMonth}`;
  const calendarEntries = useMemo(
    () =>
      calendarData.key === calendarKey ? calendarData.entries : [],
    [calendarData, calendarKey],
  );
  const calendarEntryDates = useMemo(
    () => new Set(calendarEntries.map((entry) => entry.journalDate)),
    [calendarEntries],
  );
  const visibleHabits = useMemo(
    () =>
      habitData.tenantId === selectedTenantId ? habitData.habits : [],
    [habitData, selectedTenantId],
  );
  const activeHabits = useMemo(
    () => visibleHabits.filter((habit) => habit.status === "active"),
    [visibleHabits],
  );
  const archivedHabits = useMemo(
    () => visibleHabits.filter((habit) => habit.status === "archived"),
    [visibleHabits],
  );
  const activeHabitIds = useMemo(
    () => new Set(activeHabits.map((habit) => habit.id)),
    [activeHabits],
  );
  const archivedResponses = currentEntry.content.habitResponses.filter(
    (response) => !activeHabitIds.has(response.habitId),
  );
  const calendarCells = useMemo(
    () => getCalendarCells(currentMonth),
    [currentMonth],
  );
  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${currentMonth}-15T12:00:00.000Z`));
  const statisticsRange = useMemo(() => {
    const dates = calendarCells.filter(Boolean);
    return {
      from: `${currentMonth}-01`,
      to: dates[dates.length - 1] ?? `${currentMonth}-01`,
    };
  }, [calendarCells, currentMonth]);
  const statisticsKey = `${selectedTenantId}:${currentMonth}:${statisticsReloadKey}`;
  const currentStatistics =
    statisticsData.key === statisticsKey
      ? statisticsData
      : { key: statisticsKey, data: null, error: "", loading: true };
  const weekdayLabels = useMemo(() => {
    const monday = new Date("2024-01-01T12:00:00.000Z");
    return Array.from({ length: 7 }, (_, index) => {
      const day = new Date(monday);
      day.setUTCDate(monday.getUTCDate() + index);
      return new Intl.DateTimeFormat(locale, {
        weekday: "short",
        timeZone: "UTC",
      }).format(day);
    });
  }, [locale]);

  useEffect(() => {
    if (!selectedTenantId) {
      setSettings({
        tenantId: "",
        timezone: DEFAULT_TIME_ZONE,
        version: 0,
      });
      setHistoryData({ tenantId: "", entries: [] });
      return undefined;
    }

    const controller = new AbortController();
    let active = true;
    setSettings({ tenantId: "", timezone: DEFAULT_TIME_ZONE, version: 0 });
    setSettingsTimezone(DEFAULT_TIME_ZONE);
    setSettingsTargets({ ...DEFAULT_TARGETS });
    setSettingsMessage("");
    setSearchResults(null);
    setSearchError("");
    setSearchText("");
    setHabitError("");
    setHabitMessage("");
    api
      .get("/life/v1/journal/settings", {
        params: { tenantId: selectedTenantId },
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (!active) return;
        const nextSettings = {
          tenantId: selectedTenantId,
          timezone: data.timezone,
          version: data.version,
        };
        setSettings(nextSettings);
        setSettingsTimezone(data.timezone);
        setSettingsTargets(data.targets);
        setSelectedDate(getDateKey(new Date(), data.timezone));
      })
      .catch(() => {
        if (active) {
          setSettings({
            tenantId: selectedTenantId,
            timezone: DEFAULT_TIME_ZONE,
            version: 0,
          });
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedTenantId]);

  useEffect(() => {
    if (!selectedTenantId || settings.tenantId !== selectedTenantId) {
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    setHabitLoading(true);
    setHabitError("");
    api
      .get("/life/v1/journal/habits", {
        params: { tenantId: selectedTenantId },
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (active) setHabitData({ tenantId: selectedTenantId, ...data });
      })
      .catch(() => {
        if (active) {
          setHabitData({ tenantId: selectedTenantId, habits: [], version: 0 });
          setHabitError(text.habitsLoading);
        }
      })
      .finally(() => {
        if (active) setHabitLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedTenantId, settings.tenantId, text]);

  useEffect(() => {
    if (!selectedTenantId || settings.tenantId !== selectedTenantId) {
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    setEntryData({
      key: entryKey,
      loading: true,
      entry: null,
      content: createEmptyEntry(timezone),
      error: "",
      message: "",
      busy: false,
      dirty: false,
    });
    api
      .get(`/life/v1/journal/entries/${selectedDate}`, {
        params: { tenantId: selectedTenantId },
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (!active) return;
        setEntryData({
          key: entryKey,
          loading: false,
          entry: data,
          content: data,
          error: "",
          message: "",
          busy: false,
          dirty: false,
        });
      })
      .catch((error) => {
        if (!active) return;
        if (error.response?.status === 404) {
          setEntryData({
            key: entryKey,
            loading: false,
            entry: null,
            content: createEmptyEntry(timezone),
            error: "",
            message: "",
            busy: false,
            dirty: false,
          });
          return;
        }
        setEntryData({
          key: entryKey,
          loading: false,
          entry: null,
          content: createEmptyEntry(timezone),
          error: getEntryError(error, text),
          message: "",
          busy: false,
          dirty: false,
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    entryKey,
    selectedDate,
    selectedTenantId,
    settings.tenantId,
    text,
    timezone,
  ]);

  useEffect(() => {
    if (!selectedTenantId || settings.tenantId !== selectedTenantId) {
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    api
      .get("/life/v1/journal/entries", {
        params: { tenantId: selectedTenantId, limit: 30 },
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (active) setHistoryData({ tenantId: selectedTenantId, ...data });
      })
      .catch(() => {
        if (active) setHistoryData({ tenantId: selectedTenantId, entries: [] });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedTenantId, settings.tenantId]);

  useEffect(() => {
    if (!selectedTenantId || settings.tenantId !== selectedTenantId) {
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    api
      .get("/life/v1/journal/calendar", {
        params: { tenantId: selectedTenantId, month: currentMonth },
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (active) setCalendarData({ key: calendarKey, entries: data.entries });
      })
      .catch(() => {
        if (active) setCalendarData({ key: calendarKey, entries: [] });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [calendarKey, currentMonth, selectedTenantId, settings.tenantId]);

  useEffect(() => {
    if (!selectedTenantId || settings.tenantId !== selectedTenantId) {
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    setStatisticsData({ key: statisticsKey, data: null, error: "", loading: true });
    api
      .get("/life/v1/journal/statistics", {
        params: {
          tenantId: selectedTenantId,
          ...statisticsRange,
        },
        signal: controller.signal,
      })
      .then(({ data }) => {
        if (active) {
          setStatisticsData({
            key: statisticsKey,
            data,
            error: "",
            loading: false,
          });
        }
      })
      .catch(() => {
        if (active) {
          setStatisticsData({
            key: statisticsKey,
            data: null,
            error: text.unavailable,
            loading: false,
          });
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    selectedTenantId,
    settings.tenantId,
    statisticsKey,
    statisticsRange,
    text,
  ]);

  const updateContent = (update) => {
    setEntryData((current) =>
      current.key === entryKey
        ? {
            ...current,
            content: { ...current.content, ...update },
            dirty: true,
            message: "",
          }
        : current,
    );
  };

  const updateNestedContent = (section, field, value) => {
    setEntryData((current) =>
      current.key === entryKey
        ? {
            ...current,
            content: {
              ...current.content,
              [section]: { ...current.content[section], [field]: value },
            },
            dirty: true,
            message: "",
          }
        : current,
    );
  };

  const updateHabitValue = (habit, value) => {
    const responses = [...currentEntry.content.habitResponses];
    const existingIndex = responses.findIndex(
      (response) => response.habitId === habit.id,
    );
    const response = {
      habitId: habit.id,
      labelSnapshot:
        existingIndex >= 0
          ? responses[existingIndex].labelSnapshot
          : habit.name,
      value,
    };
    if (existingIndex >= 0) responses[existingIndex] = response;
    else responses.push(response);
    updateContent({ habitResponses: responses });
  };

  const sendHabitMutation = async (method, path, body) => {
    if (
      !selectedTenantId ||
      habitData.tenantId !== selectedTenantId ||
      habitBusy
    ) {
      return false;
    }
    setHabitBusy(true);
    setHabitError("");
    setHabitMessage("");
    try {
      await getCsrfToken();
      const requestConfig = { params: { tenantId: selectedTenantId } };
      const response =
        method === "post"
          ? await api.post(path, body, requestConfig)
          : method === "patch"
            ? await api.patch(path, body, requestConfig)
            : await api.put(path, body, requestConfig);
      setHabitData({ tenantId: selectedTenantId, ...response.data });
      setSettings((current) =>
        current.tenantId === selectedTenantId
            ? { ...current, version: response.data.version }
            : current,
      );
      setHabitMessage(text.habitSaved);
      setStatisticsReloadKey((current) => current + 1);
      return true;
    } catch (error) {
      setHabitError(getHabitError(error, text));
      return false;
    } finally {
      setHabitBusy(false);
    }
  };

  const createHabit = async (event) => {
    event.preventDefault();
    const saved = await sendHabitMutation("post", "/life/v1/journal/habits", {
      name: habitName,
      frequencyPerWeek: Number(habitFrequency),
      version: habitData.version,
    });
    if (saved) {
      setHabitName("");
      setHabitFrequency(7);
    }
  };

  const updateHabit = (habitId, changes) =>
    sendHabitMutation(
      "patch",
      `/life/v1/journal/habits/${habitId}`,
      { ...changes, version: habitData.version },
    );

  const moveHabit = (habitId, offset) => {
    const currentIndex = activeHabits.findIndex(
      (habit) => habit.id === habitId,
    );
    const nextIndex = currentIndex + offset;
    if (currentIndex < 0 || nextIndex < 0 || nextIndex >= activeHabits.length) {
      return;
    }
    const habitIds = activeHabits.map((habit) => habit.id);
    [habitIds[currentIndex], habitIds[nextIndex]] = [
      habitIds[nextIndex],
      habitIds[currentIndex],
    ];
    void sendHabitMutation("put", "/life/v1/journal/habits/order", {
      habitIds,
      version: habitData.version,
    });
  };

  const startHabitEdit = (habit) => {
    setEditingHabitId(habit.id);
    setEditingHabitName(habit.name);
    setEditingHabitFrequency(habit.frequencyPerWeek);
    setHabitMessage("");
  };

  const saveHabitEdit = async (event, habitId) => {
    event.preventDefault();
    const saved = await updateHabit(habitId, {
      name: editingHabitName,
      frequencyPerWeek: Number(editingHabitFrequency),
    });
    if (saved) setEditingHabitId("");
  };

  const saveEntry = async (event) => {
    event.preventDefault();
    if (!selectedTenantId || currentEntry.loading || currentEntry.busy) return;
    const replacesHealth = [...Object.keys(EMPTY_WELLBEING), "mood"].some((field) => {
      const previous = field === "mood"
        ? currentEntry.entry?.mood ?? []
        : currentEntry.entry?.wellbeing?.[field] ?? null;
      const next = field === "mood"
        ? currentEntry.content.mood
        : currentEntry.content.wellbeing?.[field] ?? null;
      const hasValue = field === "mood" ? previous.length > 0 : previous !== null;
      return hasValue && ["health", "workout"].includes(currentEntry.entry?.sharedMetricProvenance?.[field]?.source) &&
        JSON.stringify(previous) !== JSON.stringify(next);
    });
    if (replacesHealth && !window.confirm(text.confirmHealthReplacement)) return;
    setEntryData((current) => ({ ...current, busy: true, message: "", error: "" }));
    try {
      await getCsrfToken();
      const { data } = await api.put(
        `/life/v1/journal/entries/${selectedDate}`,
        {
          timezone: currentEntry.content.timezone,
          habitResponses: currentEntry.content.habitResponses,
          wellbeing: currentEntry.content.wellbeing,
          mood: currentEntry.content.mood,
          reflections: currentEntry.content.reflections,
          story: currentEntry.content.story,
          healthNotes: currentEntry.content.healthNotes,
          notes: currentEntry.content.notes,
          version: currentEntry.entry?.version ?? 0,
          ...(replacesHealth ? { confirmReplaceSharedMetrics: true } : {}),
        },
        { params: { tenantId: selectedTenantId } },
      );
      setEntryData({
        key: entryKey,
        loading: false,
        entry: data,
        content: data,
        error: "",
        message: text.saved,
        busy: false,
        dirty: false,
      });
      setHistoryData((current) =>
        current.tenantId === selectedTenantId
          ? {
              ...current,
              entries: [
                data,
                ...current.entries.filter(
                  (entry) => entry.journalDate !== selectedDate,
                ),
              ]
                .sort((left, right) =>
                  right.journalDate.localeCompare(left.journalDate),
                )
                .slice(0, 30),
            }
          : current,
      );
      setCalendarData((current) =>
        current.key === calendarKey
          ? {
              ...current,
              entries: [
                ...current.entries.filter(
                  (entry) => entry.journalDate !== selectedDate,
                ),
                {
                  journalDate: selectedDate,
                  status: data.status,
                  version: data.version,
                },
              ].sort((left, right) =>
                left.journalDate.localeCompare(right.journalDate),
              ),
            }
          : current,
      );
      setStatisticsReloadKey((current) => current + 1);
    } catch (error) {
      setEntryData((current) => ({
        ...current,
        error: getEntryError(error, text),
        busy: false,
      }));
    }
  };

  const changeEntryStatus = async (status) => {
    if (
      !selectedTenantId ||
      !currentEntry.entry ||
      currentEntry.busy ||
      currentEntry.dirty
    ) {
      return;
    }
    setEntryData((current) => ({ ...current, busy: true, error: "", message: "" }));
    try {
      await getCsrfToken();
      const action = status === "completed" ? "complete" : "reopen";
      const { data } = await api.post(
        `/life/v1/journal/entries/${selectedDate}/${action}`,
        { version: currentEntry.entry.version },
        { params: { tenantId: selectedTenantId } },
      );
      setEntryData((current) => ({
        ...current,
        entry: data,
        content: data,
        busy: false,
        dirty: false,
      }));
      setCalendarData((current) =>
        current.key === calendarKey
          ? {
              ...current,
              entries: current.entries.map((entry) =>
                entry.journalDate === selectedDate
                  ? { ...entry, status: data.status, version: data.version }
                  : entry,
              ),
            }
          : current,
      );
      setHistoryData((current) =>
        current.tenantId === selectedTenantId
          ? {
              ...current,
              entries: current.entries.map((entry) =>
                entry.journalDate === selectedDate
                  ? { ...entry, status: data.status, version: data.version }
                  : entry,
              ),
            }
          : current,
      );
      setStatisticsReloadKey((current) => current + 1);
    } catch (error) {
      setEntryData((current) => ({
        ...current,
        error: getEntryError(error, text),
        busy: false,
      }));
    }
  };

  const updateSettings = async (event) => {
    event.preventDefault();
    if (
      !selectedTenantId ||
      settings.tenantId !== selectedTenantId ||
      settingsBusy
    ) {
      return;
    }
    setSettingsBusy(true);
    setSettingsMessage("");
    try {
      await getCsrfToken();
      const { data } = await api.patch(
        "/life/v1/journal/settings",
        {
          timezone: settingsTimezone,
          targets: settingsTargets,
          version: settings.version,
        },
        { params: { tenantId: selectedTenantId } },
      );
      setSettings({ tenantId: selectedTenantId, ...data });
      setSettingsTargets(data.targets);
      setHabitData((current) =>
        current.tenantId === selectedTenantId
          ? { ...current, version: data.version }
          : current,
      );
      setStatisticsReloadKey((current) => current + 1);
      setSettingsMessage(text.settingsSaved);
    } catch (error) {
      setSettingsMessage(getEntryError(error, text));
    } finally {
      setSettingsBusy(false);
    }
  };

  const runSearch = async (event) => {
    event.preventDefault();
    if (!selectedTenantId || searchBusy) return;
    setSearchBusy(true);
    setSearchError("");
    try {
      const { data } = await api.get("/life/v1/journal/search", {
        params: { tenantId: selectedTenantId, q: searchText },
      });
      setSearchResults({ tenantId: selectedTenantId, entries: data.entries });
    } catch (error) {
      setSearchError(
        error.response?.status === 400 ? text.invalidInput : text.searchFailed,
      );
      setSearchResults(null);
    } finally {
      setSearchBusy(false);
    }
  };

  const moveMonth = (amount) => {
    const [year, month] = currentMonth.split("-").map(Number);
    const next = new Date(Date.UTC(year, month - 1 + amount, 1));
    const nextMonth = `${next.getUTCFullYear()}-${String(
      next.getUTCMonth() + 1,
    ).padStart(2, "0")}`;
    setSelectedDate(`${nextMonth}-01`);
  };

  const renderReflectionField = (section, field) => (
    <label className="journal-field" key={`${section}-${field}`}>
      <span className="journal-field__label">{text[field]}</span>
      <textarea
        className="life-input journal-textarea"
        maxLength={5000}
        onChange={(event) =>
          updateNestedContent(section, field, event.target.value)
        }
        rows={3}
        value={currentEntry.content[section]?.[field] ?? ""}
      />
    </label>
  );

  const renderWellbeingFields = () => (
    <div className="journal-wellbeing-grid">
      {[
        ["sleepHours", "number", 0, 24, "any"],
        ["waterLiters", "number", 0, 30, "any"],
        ["steps", "number", 0, 300000, "1"],
        ["workoutMinutes", "number", 0, 1440, "1"],
        ["energy", "number", 1, 10, "1"],
      ].map(([field, type, min, max, step]) => (
        <TextField
          key={field}
          label={text[field]}
          min={min}
          max={max}
          step={step}
          type={type}
          value={currentEntry.content.wellbeing?.[field] ?? ""}
          onChange={(event) => {
            const value =
              event.target.value === "" ? null : Number(event.target.value);
            updateNestedContent("wellbeing", field, value);
          }}
        />
      ))}
    </div>
  );

  if (!selectedTenantId) {
    return (
      <section className="life-page journal-page">
        <ModuleTheme as="article" className="life-card" module="journal">
          <h1>{text.title}</h1>
          <p className="journal-empty-state">{text.workspaceUnavailable}</p>
        </ModuleTheme>
      </section>
    );
  }

  return (
    <section aria-labelledby="journal-title" className="life-page journal-page">
      <header className="life-page-heading journal-heading">
        <div>
          <p className="life-eyebrow">Life2.0</p>
          <h1 id="journal-title">{text.title}</h1>
          <p className="life-page-heading__description">{text.intro}</p>
        </div>
        <div className="journal-heading__status">
          <StatusBadge
            status={
              currentEntry.entry?.status === "completed" ? "success" : "neutral"
            }
          >
            {currentEntry.entry?.status === "completed"
              ? text.statusCompleted
              : text.statusDraft}
          </StatusBadge>
        </div>
      </header>

      <div className="journal-layout">
        <main className="journal-main">
          <WidgetCard
            className="journal-editor"
            module="journal"
            title={formatJournalDate(selectedDate, locale)}
            description={
              currentEntry.entry
                ? currentEntry.entry.status === "completed"
                  ? text.statusCompleted
                  : text.statusDraft
                : text.noEntry
            }
            action={
              <TextField
                label={text.date}
                type="date"
                value={selectedDate}
                onChange={(event) => {
                  if (event.target.value) setSelectedDate(event.target.value);
                }}
              />
            }
          >
            {currentEntry.loading ? (
              <p className="life-notice" role="status">{text.loading}</p>
            ) : currentEntry.error ? (
              <p className="life-inline-error" role="alert">
                {currentEntry.error}
              </p>
            ) : (
              <form className="journal-form" onSubmit={saveEntry}>
                <div className="journal-mode-switch" aria-label={text.mode}>
                  <Button
                    aria-pressed={mode === "full"}
                    onClick={() => setMode("full")}
                    variant={mode === "full" ? "primary" : "secondary"}
                  >
                    {text.fullMode}
                  </Button>
                  <Button
                    aria-pressed={mode === "guided"}
                    onClick={() => setMode("guided")}
                    variant={mode === "guided" ? "primary" : "secondary"}
                  >
                    {text.guidedMode}
                  </Button>
                </div>

                {mode === "guided" ? (
                  <section
                    aria-label={`${text.step} ${guidedStep + 1} / ${GUIDED_FIELDS.length}`}
                    className="journal-guided"
                  >
                    <div className="journal-guided__heading">
                      <p className="life-eyebrow">
                        {text.step} {guidedStep + 1} / {GUIDED_FIELDS.length}
                      </p>
                      <h2>{text[GUIDED_FIELDS[guidedStep][1]]}</h2>
                    </div>
                    {renderReflectionField(...GUIDED_FIELDS[guidedStep])}
                    <div className="journal-guided__controls">
                      <Button
                        disabled={guidedStep === 0}
                        onClick={() =>
                          setGuidedStep((current) => Math.max(0, current - 1))
                        }
                        variant="secondary"
                      >
                        {text.previous}
                      </Button>
                      <Button
                        disabled={guidedStep === GUIDED_FIELDS.length - 1}
                        onClick={() =>
                          setGuidedStep((current) =>
                            Math.min(GUIDED_FIELDS.length - 1, current + 1),
                          )
                        }
                        variant="secondary"
                      >
                        {text.next}
                      </Button>
                    </div>
                  </section>
                ) : (
                  <>
                    <section className="journal-form-section">
                      <h2>{text.reflections}</h2>
                      <div className="journal-fields-grid">
                        {GUIDED_FIELDS.slice(0, 5).map((field) =>
                          renderReflectionField(...field),
                        )}
                      </div>
                    </section>
                    <section className="journal-form-section">
                      <h2>{text.story}</h2>
                      <div className="journal-fields-grid">
                        {GUIDED_FIELDS.slice(5).map((field) =>
                          renderReflectionField(...field),
                        )}
                      </div>
                    </section>
                  </>
                )}

                <section className="journal-form-section">
                  <h2>{text.habitsToday}</h2>
                  {habitLoading ? (
                    <p className="life-notice" role="status">{text.loading}</p>
                  ) : habitError ? (
                    <p className="life-inline-error" role="alert">
                      {habitError}
                    </p>
                  ) : (
                    <>
                      {activeHabits.length === 0 &&
                      archivedResponses.length === 0 ? (
                        <p className="journal-empty-state">{text.noHabits}</p>
                      ) : (
                        <div className="journal-habit-checklist">
                          {activeHabits.map((habit) => {
                            const response =
                              currentEntry.content.habitResponses.find(
                                (item) => item.habitId === habit.id,
                              );
                            const selectedValue = response?.value ?? "unset";
                            return (
                              <div
                                className="journal-habit-checklist__row"
                                key={habit.id}
                              >
                                <div className="journal-habit-checklist__label">
                                  <strong>
                                    {response?.labelSnapshot ?? habit.name}
                                  </strong>
                                  <small>
                                    {habit.frequencyPerWeek} / 7
                                  </small>
                                </div>
                                <div
                                  aria-label={habit.name}
                                  className="journal-habit-checklist__values"
                                  role="group"
                                >
                                  {[
                                    ["yes", text.habitValueYes],
                                    ["no", text.habitValueNo],
                                    ["skipped", text.habitValueSkipped],
                                    ["unset", text.habitValueUnset],
                                  ].map(([value, label]) => (
                                    <button
                                      aria-pressed={selectedValue === value}
                                      className={
                                        selectedValue === value
                                          ? "journal-habit-value journal-habit-value--selected"
                                          : "journal-habit-value"
                                      }
                                      key={value}
                                      onClick={() =>
                                        updateHabitValue(habit, value)
                                      }
                                      type="button"
                                    >
                                      {label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                          {archivedResponses.map((response) => (
                            <div
                              className="journal-habit-checklist__row journal-habit-checklist__row--archived"
                              key={response.habitId}
                            >
                              <strong>{response.labelSnapshot}</strong>
                              <StatusBadge status="neutral">
                                {text[`habitValue${response.value[0].toUpperCase()}${response.value.slice(1)}`] ??
                                  response.value}
                              </StatusBadge>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </section>

                <section className="journal-form-section">
                  <h2>{text.mood}</h2>
                  <div className="journal-mood-list">
                    {MOODS.map((mood) => {
                      const selected = currentEntry.content.mood.includes(mood);
                      return (
                        <button
                          aria-pressed={selected}
                          className={`journal-mood${
                            selected ? " journal-mood--selected" : ""
                          }`}
                          key={mood}
                          onClick={() =>
                            updateContent({
                              mood: selected
                                ? currentEntry.content.mood.filter(
                                    (value) => value !== mood,
                                  )
                                : [...currentEntry.content.mood, mood],
                            })
                          }
                          type="button"
                        >
                          {text[`mood_${mood}`] ?? mood}
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="journal-form-section">
                  <h2>{text.wellbeing}</h2>
                  {renderWellbeingFields()}
                  <label className="journal-field">
                    <span className="journal-field__label">{text.healthNotes}</span>
                    <textarea
                      className="life-input journal-textarea"
                      maxLength={5000}
                      onChange={(event) =>
                        updateContent({ healthNotes: event.target.value })
                      }
                      rows={3}
                      value={currentEntry.content.healthNotes}
                    />
                  </label>
                </section>
                <section className="journal-form-section">
                  <h2>{text.notes}</h2>
                  <label className="journal-field">
                    <span className="journal-field__label">{text.notes}</span>
                    <textarea
                      className="life-input journal-textarea"
                      maxLength={5000}
                      onChange={(event) =>
                        updateContent({ notes: event.target.value })
                      }
                      rows={4}
                      value={currentEntry.content.notes}
                    />
                  </label>
                </section>
                <div className="journal-form-actions">
                  <div aria-live="polite">
                    {currentEntry.error && (
                      <p className="life-inline-error" role="alert">
                        {currentEntry.error}
                      </p>
                    )}
                    {currentEntry.message && (
                      <p className="journal-success" role="status">
                        {currentEntry.message}
                      </p>
                    )}
                    {currentEntry.dirty && (
                      <p className="life-notice" role="status">
                        {text.unsaved}
                      </p>
                    )}
                  </div>
                  <div className="journal-form-actions__buttons">
                    {currentEntry.entry?.status === "completed" ? (
                      <Button
                        disabled={currentEntry.busy || currentEntry.dirty}
                        onClick={() => void changeEntryStatus("draft")}
                        variant="secondary"
                      >
                        {text.reopen}
                      </Button>
                    ) : (
                      <Button
                        disabled={
                          currentEntry.busy ||
                          currentEntry.dirty ||
                          !currentEntry.entry
                        }
                        onClick={() => void changeEntryStatus("completed")}
                        variant="secondary"
                      >
                        {text.complete}
                      </Button>
                    )}
                    <Button disabled={currentEntry.busy} type="submit">
                      {currentEntry.busy ? text.saving : text.save}
                    </Button>
                  </div>
                </div>
              </form>
            )}
          </WidgetCard>

          <WidgetCard module="journal" title={text.history}>
            {historyData.tenantId !== selectedTenantId ||
            historyData.entries.length === 0 ? (
              <p className="journal-empty-state">{text.noHistory}</p>
            ) : (
              <ul className="journal-history-list">
                {historyData.entries.map((entry) => (
                  <li key={entry.journalDate}>
                    <button
                      aria-current={
                        entry.journalDate === selectedDate ? "date" : undefined
                      }
                      className="journal-history-list__date"
                      onClick={() => setSelectedDate(entry.journalDate)}
                      type="button"
                    >
                      {formatJournalDate(entry.journalDate, locale)}
                    </button>
                    <StatusBadge
                      status={
                        entry.status === "completed" ? "success" : "neutral"
                      }
                    >
                      {entry.status === "completed"
                        ? text.statusCompleted
                        : text.statusDraft}
                    </StatusBadge>
                  </li>
                ))}
              </ul>
            )}
          </WidgetCard>

          <WidgetCard
            module="journal"
            title={text.statistics}
            description={`${text.statisticsPeriod}: ${monthLabel}`}
          >
            {currentStatistics.loading ? (
              <p className="life-notice" role="status">{text.loading}</p>
            ) : currentStatistics.error ? (
              <p className="life-inline-error" role="alert">
                {currentStatistics.error}
              </p>
            ) : !currentStatistics.data ||
              currentStatistics.data.summary.daysWithEntry === 0 ? (
              <p className="journal-empty-state">{text.noStatistics}</p>
            ) : (
              <>
                <div className="journal-stat-summary">
                  <div className="journal-stat-card">
                    <span>{text.daysWithEntry}</span>
                    <strong>
                      {currentStatistics.data.summary.daysWithEntry}
                    </strong>
                  </div>
                  <div className="journal-stat-card">
                    <span>{text.completedEntries}</span>
                    <strong>
                      {currentStatistics.data.summary.completedEntries}
                    </strong>
                  </div>
                </div>

                <section className="journal-stat-section">
                  <h3>{text.averages}</h3>
                  <div className="journal-stat-grid">
                    {[
                      ["sleepHours", text.averageSleep, " h"],
                      ["waterLiters", text.averageWater, " L"],
                      ["steps", text.averageSteps, ""],
                      ["workoutMinutes", text.averageWorkout, " min"],
                      ["energy", text.averageEnergy, " / 10"],
                    ].map(([field, label, unit]) => {
                      const metric =
                        currentStatistics.data.wellbeing[field];
                      return (
                        <div className="journal-stat-card" key={field}>
                          <span>{label}</span>
                          <strong>
                            {metric.average === null
                              ? "—"
                              : `${new Intl.NumberFormat(locale, {
                                  maximumFractionDigits: 2,
                                }).format(metric.average)}${unit}`}
                          </strong>
                          <small>
                            {metric.daysWithData} {text.daysWithData.toLowerCase()}
                          </small>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="journal-stat-section">
                  <h3>{text.goals}</h3>
                  <div className="journal-goal-list">
                    {[
                      ["sleepHours", text.targetSleep],
                      ["waterLiters", text.targetWater],
                      ["steps", text.targetSteps],
                      ["workoutMinutes", text.targetWorkout],
                    ].map(([field, label]) => {
                      const goal = currentStatistics.data.targets[field];
                      return (
                        <div className="journal-goal" key={field}>
                          <div className="journal-goal__heading">
                            <strong>{label}</strong>
                            <span>
                              {goal.target === null
                                ? text.noTarget
                                : `${goal.daysMet ?? 0}/${goal.daysWithData}`}
                            </span>
                          </div>
                          {goal.target !== null && (
                            <div
                              aria-label={`${label} ${goal.completionRate ?? 0}%`}
                              aria-valuemax="100"
                              aria-valuemin="0"
                              aria-valuenow={goal.completionRate ?? 0}
                              className="journal-goal__track"
                              role="progressbar"
                            >
                              <span
                                style={{
                                  width: `${goal.completionRate ?? 0}%`,
                                }}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="journal-stat-section">
                  <h3>{text.moods}</h3>
                  {Object.keys(currentStatistics.data.moods).length ? (
                    <ul className="journal-mood-stat-list">
                      {Object.entries(currentStatistics.data.moods)
                        .sort((left, right) => right[1] - left[1])
                        .map(([mood, count]) => (
                          <li key={mood}>
                            <span>{text[`mood_${mood}`] ?? mood}</span>
                            <strong>{count}</strong>
                          </li>
                        ))}
                    </ul>
                  ) : (
                    <p className="journal-empty-state">{text.noStatistics}</p>
                  )}
                </section>

                <section className="journal-stat-section">
                  <h3>{text.habitProgress}</h3>
                  {currentStatistics.data.habits.length ? (
                    <div className="journal-table-scroll">
                      <table className="journal-stat-table">
                        <thead>
                          <tr>
                            <th scope="col">{text.habitName}</th>
                            <th scope="col">{text.habitDone}</th>
                            <th scope="col">{text.habitNotDone}</th>
                            <th scope="col">{text.habitSkipped}</th>
                            <th scope="col">{text.rate}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {currentStatistics.data.habits.map((habit) => (
                            <tr key={habit.id}>
                              <th scope="row">{habit.name}</th>
                              <td>{habit.counts.yes}</td>
                              <td>{habit.counts.no}</td>
                              <td>{habit.counts.skipped}</td>
                              <td>
                                {habit.completionRate === null
                                  ? "—"
                                  : `${habit.completionRate}%`}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="journal-empty-state">{text.noHabits}</p>
                  )}
                </section>
              </>
            )}
          </WidgetCard>
        </main>

        <aside className="journal-sidebar">
          <WidgetCard module="journal" title={text.addHabitTitle}>
            <form className="journal-habit-create" onSubmit={createHabit}>
              <TextField
                label={text.habitName}
                maxLength={80}
                onChange={(event) => setHabitName(event.target.value)}
                required
                value={habitName}
              />
              <SelectField
                label={text.frequencyPerWeek}
                onChange={(event) =>
                  setHabitFrequency(Number(event.target.value))
                }
                options={Array.from({ length: 7 }, (_, index) => ({
                  value: String(index + 1),
                  label: String(index + 1),
                }))}
                value={String(habitFrequency)}
              />
              <Button
                disabled={
                  habitBusy ||
                  habitLoading ||
                  habitData.tenantId !== selectedTenantId
                }
                type="submit"
                variant="secondary"
              >
                {text.addHabit}
              </Button>
            </form>

            {habitError && (
              <p className="life-inline-error" role="alert">
                {habitError}
              </p>
            )}
            {habitMessage && (
              <p className="journal-success" role="status">
                {habitMessage}
              </p>
            )}

            <section className="journal-habit-management">
              <h3>{text.activeHabits}</h3>
              {activeHabits.length === 0 ? (
                <p className="journal-empty-state">{text.noHabits}</p>
              ) : (
                <ul className="journal-habit-list">
                  {activeHabits.map((habit, index) => (
                    <li key={habit.id}>
                      {editingHabitId === habit.id ? (
                        <form
                          className="journal-habit-edit"
                          onSubmit={(event) =>
                            void saveHabitEdit(event, habit.id)
                          }
                        >
                          <TextField
                            label={text.habitName}
                            maxLength={80}
                            onChange={(event) =>
                              setEditingHabitName(event.target.value)
                            }
                            required
                            value={editingHabitName}
                          />
                          <SelectField
                            label={text.frequencyPerWeek}
                            onChange={(event) =>
                              setEditingHabitFrequency(
                                Number(event.target.value),
                              )
                            }
                            options={Array.from({ length: 7 }, (_, day) => ({
                              value: String(day + 1),
                              label: String(day + 1),
                            }))}
                            value={String(editingHabitFrequency)}
                          />
                          <div className="journal-habit-list__actions">
                            <Button disabled={habitBusy} type="submit">
                              {text.saveHabit}
                            </Button>
                            <Button
                              disabled={habitBusy}
                              onClick={() => setEditingHabitId("")}
                              variant="secondary"
                            >
                              {text.cancel}
                            </Button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="journal-habit-list__details">
                            <strong>{habit.name}</strong>
                            <small>
                              {habit.frequencyPerWeek} / 7
                            </small>
                          </div>
                          <div className="journal-habit-list__actions">
                            <Button
                              aria-label={`${text.moveUp}: ${habit.name}`}
                              disabled={habitBusy || index === 0}
                              onClick={() => moveHabit(habit.id, -1)}
                              variant="ghost"
                            >
                              ↑
                            </Button>
                            <Button
                              aria-label={`${text.moveDown}: ${habit.name}`}
                              disabled={
                                habitBusy || index === activeHabits.length - 1
                              }
                              onClick={() => moveHabit(habit.id, 1)}
                              variant="ghost"
                            >
                              ↓
                            </Button>
                            <Button
                              disabled={habitBusy}
                              onClick={() => startHabitEdit(habit)}
                              variant="ghost"
                            >
                              {text.editHabit}
                            </Button>
                            <Button
                              disabled={habitBusy}
                              onClick={() =>
                                void updateHabit(habit.id, {
                                  status: "archived",
                                })
                              }
                              variant="ghost"
                            >
                              {text.archiveHabit}
                            </Button>
                          </div>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="journal-habit-management">
              <h3>{text.archivedHabits}</h3>
              {archivedHabits.length === 0 ? (
                <p className="journal-empty-state">{text.noArchivedHabits}</p>
              ) : (
                <ul className="journal-habit-list">
                  {archivedHabits.map((habit) => (
                    <li key={habit.id}>
                      <div className="journal-habit-list__details">
                        <strong>{habit.name}</strong>
                        <StatusBadge status="neutral">{text.archivedHabits}</StatusBadge>
                      </div>
                      <Button
                        disabled={habitBusy}
                        onClick={() =>
                          void updateHabit(habit.id, { status: "active" })
                        }
                        variant="secondary"
                      >
                        {text.restoreHabit}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </WidgetCard>

          <WidgetCard module="journal" title={text.calendar}>
            <div className="journal-calendar">
              <div className="journal-calendar__heading">
                <Button
                  aria-label={text.previous}
                  onClick={() => moveMonth(-1)}
                  variant="ghost"
                >
                  ‹
                </Button>
                <h3>{monthLabel}</h3>
                <Button
                  aria-label={text.next}
                  onClick={() => moveMonth(1)}
                  variant="ghost"
                >
                  ›
                </Button>
              </div>
              <div className="journal-calendar__grid" role="grid">
                {weekdayLabels.map((weekday) => (
                  <span
                    aria-label={weekday}
                    className="journal-calendar__weekday"
                    key={weekday}
                    role="columnheader"
                  >
                    {weekday}
                  </span>
                ))}
                {calendarCells.map((date, index) =>
                  date ? (
                    <button
                      aria-current={date === selectedDate ? "date" : undefined}
                      aria-label={formatJournalDate(date, locale)}
                      aria-pressed={date === selectedDate}
                      className={[
                        "journal-calendar__day",
                        calendarEntryDates.has(date)
                          ? "journal-calendar__day--has-entry"
                          : "",
                        date === selectedDate
                          ? "journal-calendar__day--selected"
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      key={date}
                      onClick={() => setSelectedDate(date)}
                      role="gridcell"
                      type="button"
                    >
                      {Number(date.slice(-2))}
                    </button>
                  ) : (
                    <span
                      aria-hidden="true"
                      className="journal-calendar__empty"
                      key={`empty-${index}`}
                      role="gridcell"
                    />
                  ),
                )}
              </div>
            </div>
          </WidgetCard>

          <WidgetCard module="journal" title={text.search}>
            <form className="journal-search" onSubmit={runSearch}>
              <TextField
                label={text.search}
                maxLength={100}
                minLength={2}
                onChange={(event) => setSearchText(event.target.value)}
                placeholder={text.searchPlaceholder}
                value={searchText}
              />
              <Button disabled={searchBusy} type="submit" variant="secondary">
                {text.searchButton}
              </Button>
            </form>
            {searchError && (
              <p className="life-inline-error" role="alert">
                {searchError}
              </p>
            )}
            {visibleSearchResults && (
              visibleSearchResults.length ? (
                <ul className="journal-search-results">
                  {visibleSearchResults.map((entry) => (
                    <li key={entry.journalDate}>
                      <button
                        onClick={() => setSelectedDate(entry.journalDate)}
                        type="button"
                      >
                        {formatJournalDate(entry.journalDate, locale)}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="journal-empty-state">{text.noResults}</p>
              )
            )}
          </WidgetCard>

          <WidgetCard module="journal" title={text.settings}>
            <form className="journal-settings" onSubmit={updateSettings}>
              <TextField
                autoComplete="off"
                label={text.timezone}
                maxLength={64}
                onChange={(event) => setSettingsTimezone(event.target.value)}
                placeholder="Europe/Rome"
                value={visibleSettingsTimezone}
              />
              <div className="journal-settings-targets">
                {[
                  ["sleepHours", text.targetSleep, 0, 24, "any"],
                  ["waterLiters", text.targetWater, 0, 30, "any"],
                  ["steps", text.targetSteps, 0, 300000, "1"],
                  ["workoutMinutes", text.targetWorkout, 0, 1440, "1"],
                ].map(([field, label, min, max, step]) => (
                  <TextField
                    helperText={text.targetOptional}
                    key={field}
                    label={label}
                    max={max}
                    min={min}
                    onChange={(event) =>
                      setSettingsTargets((current) => ({
                        ...current,
                        [field]:
                          event.target.value === ""
                            ? null
                            : Number(event.target.value),
                      }))
                    }
                    step={step}
                    type="number"
                    value={visibleSettingsTargets[field] ?? ""}
                  />
                ))}
              </div>
              {settingsMessage && (
                <p
                  className={
                    settingsMessage === text.settingsSaved
                      ? "journal-success"
                      : "life-inline-error"
                  }
                  role="status"
                >
                  {settingsMessage}
                </p>
              )}
              <Button
                disabled={
                  settingsBusy || settings.tenantId !== selectedTenantId
                }
                type="submit"
                variant="secondary"
              >
                {text.saveSettings}
              </Button>
            </form>
          </WidgetCard>
        </aside>
      </div>
    </section>
  );
};
