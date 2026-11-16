import { useEffect, useMemo, useState } from "react";
import i18next from "i18next";
import { api, getCsrfToken } from "../../services/api.js";
import { Button, ModuleTheme, StatusBadge, TextField, WidgetCard } from "../components/index.js";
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
    saveSettings: "Save timezone",
    settingsSaved: "Timezone saved.",
    versionConflict: "This entry changed in another session. Reload it before saving again.",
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
    saveSettings: "Salva fuso orario",
    settingsSaved: "Fuso orario salvato.",
    versionConflict: "Questa voce è cambiata in un'altra sessione. Ricaricala prima di salvare.",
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
  const [settingsMessage, setSettingsMessage] = useState("");
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [selectedDate, setSelectedDate] = useState(
    getDateKey(new Date(), DEFAULT_TIME_ZONE),
  );
  const visibleSearchResults =
    searchResults?.tenantId === selectedTenantId
      ? searchResults.entries
      : null;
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
  const [searchText, setSearchText] = useState("");
  const [searchResults, setSearchResults] = useState(null);
  const [searchError, setSearchError] = useState("");
  const [searchBusy, setSearchBusy] = useState(false);

  const timezone =
    settings.tenantId === selectedTenantId
      ? settings.timezone
      : DEFAULT_TIME_ZONE;
  const visibleSettingsTimezone =
    settings.tenantId === selectedTenantId
      ? settingsTimezone
      : DEFAULT_TIME_ZONE;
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
  const calendarCells = useMemo(
    () => getCalendarCells(currentMonth),
    [currentMonth],
  );
  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${currentMonth}-15T12:00:00.000Z`));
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
    setSettingsMessage("");
    setSearchResults(null);
    setSearchError("");
    setSearchText("");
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

  const saveEntry = async (event) => {
    event.preventDefault();
    if (!selectedTenantId || currentEntry.loading || currentEntry.busy) return;
    setEntryData((current) => ({ ...current, busy: true, message: "", error: "" }));
    try {
      await getCsrfToken();
      const { data } = await api.put(
        `/life/v1/journal/entries/${selectedDate}`,
        {
          ...currentEntry.content,
          version: currentEntry.entry?.version ?? 0,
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
        { timezone: settingsTimezone, version: settings.version },
        { params: { tenantId: selectedTenantId } },
      );
      setSettings({ tenantId: selectedTenantId, ...data });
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
        ["sleepHours", "number", 0, 24, "0.5"],
        ["waterLiters", "number", 0, 30, "0.1"],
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
        </main>

        <aside className="journal-sidebar">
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
