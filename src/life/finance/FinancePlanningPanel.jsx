import { useEffect, useMemo, useRef, useState } from "react";
import i18next from "i18next";
import PropTypes from "prop-types";
import { Button, TextField } from "../components/index.js";
import { financeApi } from "./financeApi.js";
import { formatFinanceDate, formatFinanceMoney, getFinanceDateKey } from "./financeFormatting.js";

const messages = {
  en: {
    title: "Planning",
    month: "Month",
    budgets: "Budgets",
    cashflow: "Cash flow",
    recurring: "Recurring",
    goals: "Savings goals",
    categoryRules: "Categorization rules",
    createRule: "Create rule",
    ruleName: "Rule name",
    priority: "Priority",
    condition: "Condition",
    addCondition: "Add condition",
    fieldDescription: "Description",
    fieldCounterparty: "Counterparty",
    fieldAccount: "Account",
    fieldOrigin: "Source",
    contains: "Contains",
    exact: "Matches exactly",
    equals: "Is",
    destinationCategory: "Destination category",
    previewReclassification: "Preview reclassification",
    confirmReclassification: "Confirm changes",
    fromDate: "From",
    toDate: "To",
    includeManual: "Explicitly include manually categorized movements",
    previousCategory: "Previous category",
    proposedCategory: "Proposed category",
    rule: "Rule",
    changed: "Updated",
    noPreviewChanges: "No applicable movements found.",
    deactivate: "Deactivate",
    activate: "Activate",
    saveRule: "Save rule",
    originManual: "Manual",
    originImport: "Import",
    originBankSync: "Bank synchronization",
    previewLimit: "Each preview is limited to 250 booked movements.",
    loading: "Loading planning data…",
    loadError: "Planning data could not be loaded.",
    saveError: "The change could not be saved.",
    retry: "Try again",
    noData: "No records for this period.",
    name: "Name",
    amount: "Amount",
    currency: "Currency",
    category: "Category allocation (optional)",
    chooseCategory: "Choose a category",
    addAllocation: "Add allocation",
    removeAllocation: "Remove",
    account: "Account (optional)",
    noAccount: "No account",
    createBudget: "Create budget",
    planned: "Planned",
    spent: "Spent",
    remaining: "Remaining",
    copyNext: "Copy to next month",
    archive: "Archive",
    actual: "Actual",
    forecast: "Forecast",
    income: "Income",
    expenses: "Expenses",
    transfersIn: "Transfers in",
    transfersOut: "Transfers out",
    net: "Net cash flow",
    forecastSavings: "Savings forecast",
    forecastInvestments: "Investment forecast",
    recurringName: "Plan name",
    kind: "Type",
    expense: "Expense",
    incomeKind: "Income",
    saving: "Savings",
    investment: "Investment",
    frequency: "Frequency",
    weekly: "Weekly",
    monthly: "Monthly",
    quarterly: "Quarterly",
    yearly: "Yearly",
    startDate: "Starts",
    endDate: "Ends (optional)",
    createRecurring: "Create recurring plan",
    pause: "Pause",
    resume: "Resume",
    expected: "Expected",
    late: "Not recorded",
    recorded: "Recorded",
    skipped: "Skipped",
    record: "Link movement",
    skip: "Skip",
    noMatchingMovement: "No matching booked movement for this date.",
    selectMovement: "Choose a movement",
    goalsTitle: "Goal name",
    target: "Target amount",
    targetDate: "Target date (optional)",
    neededMonthly: "Needed per month",
    createGoal: "Create savings goal",
    progress: "Progress",
    addContribution: "Add contribution",
    contributionDate: "Contribution date",
    note: "Note (optional)",
    complete: "Complete",
    completeUnavailable: "A goal can be completed only after it reaches its target.",
    definitions: "Forecasts are projections only; they do not create ledger movements.",
    success: "Saved.",
    unclassified: "Unclassified bank movements",
  },
  it: {
    title: "Pianificazione",
    month: "Mese",
    budgets: "Budget",
    cashflow: "Flusso di cassa",
    recurring: "Ricorrenze",
    goals: "Obiettivi di risparmio",
    categoryRules: "Regole di categorizzazione",
    createRule: "Crea regola",
    ruleName: "Nome regola",
    priority: "Priorità",
    condition: "Condizione",
    addCondition: "Aggiungi condizione",
    fieldDescription: "Descrizione",
    fieldCounterparty: "Controparte",
    fieldAccount: "Conto",
    fieldOrigin: "Provenienza",
    contains: "Contiene",
    exact: "Corrisponde esattamente",
    equals: "È",
    destinationCategory: "Categoria di destinazione",
    previewReclassification: "Anteprima riclassificazione",
    confirmReclassification: "Conferma modifiche",
    fromDate: "Dal",
    toDate: "Al",
    includeManual: "Includi esplicitamente i movimenti categorizzati manualmente",
    previousCategory: "Categoria precedente",
    proposedCategory: "Categoria proposta",
    rule: "Regola",
    changed: "Aggiornati",
    noPreviewChanges: "Nessun movimento applicabile.",
    deactivate: "Disattiva",
    activate: "Attiva",
    saveRule: "Salva regola",
    originManual: "Manuale",
    originImport: "Importazione",
    originBankSync: "Sincronizzazione bancaria",
    previewLimit: "Ogni anteprima è limitata a 250 movimenti registrati.",
    loading: "Caricamento dati di pianificazione…",
    loadError: "Impossibile caricare i dati di pianificazione.",
    saveError: "Impossibile salvare la modifica.",
    retry: "Riprova",
    noData: "Nessun dato per questo periodo.",
    name: "Nome",
    amount: "Importo",
    currency: "Valuta",
    category: "Allocazione categoria (facoltativa)",
    chooseCategory: "Scegli una categoria",
    addAllocation: "Aggiungi allocazione",
    removeAllocation: "Rimuovi",
    account: "Conto (facoltativo)",
    noAccount: "Nessun conto",
    createBudget: "Crea budget",
    planned: "Pianificato",
    spent: "Speso",
    remaining: "Rimanente",
    copyNext: "Copia nel mese successivo",
    archive: "Archivia",
    actual: "Effettivo",
    forecast: "Previsione",
    income: "Entrate",
    expenses: "Uscite",
    transfersIn: "Trasferimenti in entrata",
    transfersOut: "Trasferimenti in uscita",
    net: "Flusso netto",
    forecastSavings: "Risparmio previsto",
    forecastInvestments: "Investimenti previsti",
    recurringName: "Nome piano",
    kind: "Tipo",
    expense: "Uscita",
    incomeKind: "Entrata",
    saving: "Risparmio",
    investment: "Investimento",
    frequency: "Frequenza",
    weekly: "Settimanale",
    monthly: "Mensile",
    quarterly: "Trimestrale",
    yearly: "Annuale",
    startDate: "Inizio",
    endDate: "Fine (facoltativa)",
    createRecurring: "Crea piano ricorrente",
    pause: "Sospendi",
    resume: "Riprendi",
    expected: "Prevista",
    late: "Non registrata",
    recorded: "Registrata",
    skipped: "Saltata",
    record: "Collega movimento",
    skip: "Salta",
    noMatchingMovement: "Nessun movimento registrato corrispondente a questa data.",
    selectMovement: "Scegli un movimento",
    goalsTitle: "Nome obiettivo",
    target: "Importo obiettivo",
    targetDate: "Data obiettivo (facoltativa)",
    neededMonthly: "Necessario al mese",
    createGoal: "Crea obiettivo di risparmio",
    progress: "Avanzamento",
    addContribution: "Aggiungi contributo",
    contributionDate: "Data contributo",
    note: "Nota (facoltativa)",
    complete: "Completa",
    completeUnavailable: "L'obiettivo può essere completato solo dopo aver raggiunto il target.",
    definitions: "Le previsioni sono proiezioni e non creano movimenti nel registro.",
    success: "Salvato.",
    unclassified: "Movimenti bancari non classificati",
  },
};

const getText = () =>
  messages[i18next.language?.startsWith("it") ? "it" : "en"];

const makeIdempotencyKey = () => {
  if (!globalThis.crypto?.randomUUID) {
    throw new Error("Secure idempotency keys are unavailable in this browser.");
  }
  return globalThis.crypto.randomUUID();
};

const errorCode = (error) =>
  error?.response?.data?.code || error?.message || "FINANCE_REQUEST_FAILED";

const nextMonth = (month) => {
  const date = new Date(`${month}-01T00:00:00.000Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString().slice(0, 7);
};

const getMatchingTransactions = (occurrence, transactions) =>
  transactions.filter(
    (transaction) =>
      transaction.status === "booked" &&
      transaction.currency === occurrence.currency &&
      transaction.bookingDate === occurrence.date &&
      (occurrence.kind === "income" || occurrence.kind === "expense"
        ? transaction.cashflowKind === occurrence.kind
        : transaction.transferRole === "destination"),
  );

const FinancePlanningPanel = ({
  tenantId,
  isOwner,
  categories,
  accounts,
  transactions,
}) => {
  const text = getText();
  const locale = i18next.language?.startsWith("it") ? "it-IT" : "en-GB";
  const [month, setMonth] = useState(getFinanceDateKey().slice(0, 7));
  const [section, setSection] = useState("budgets");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [recurringKind, setRecurringKind] = useState("expense");
  const [ruleConditions, setRuleConditions] = useState([
    { field: "description", operator: "contains", value: "" },
  ]);
  const [categoryRulePreview, setCategoryRulePreview] = useState(null);
  const [selectedRuleIds, setSelectedRuleIds] = useState([]);
  const [includeManual, setIncludeManual] = useState(false);
  const [budgetAllocations, setBudgetAllocations] = useState([]);
  const idempotencyKeys = useRef(new Map());
  const activeCategories = useMemo(
    () => categories.filter((category) => category.status === "active"),
    [categories],
  );
  const activeAccounts = useMemo(
    () => accounts.filter((account) => account.status === "active"),
    [accounts],
  );
  const categoryNames = useMemo(
    () => new Map(activeCategories.map((category) => [category.id, category.name])),
    [activeCategories],
  );
  const visibleCategoryRulePreview =
    categoryRulePreview?.tenantId === tenantId ? categoryRulePreview : null;

  useEffect(() => {
    setCategoryRulePreview(null);
    setSelectedRuleIds([]);
    setIncludeManual(false);
    setRuleConditions([
      { field: "description", operator: "contains", value: "" },
    ]);
    setNotice("");
    setActionError("");
    idempotencyKeys.current.clear();
  }, [tenantId]);

  useEffect(() => {
    if (!tenantId) {
      setLoading(false);
      setData(null);
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setData(null);
    setLoadError("");
    Promise.all([
      financeApi.listBudgets(tenantId, month, controller.signal),
      financeApi.getCashflow(tenantId, month, controller.signal),
      financeApi.listRecurring(tenantId, month, controller.signal),
      financeApi.listSavingsGoals(tenantId, controller.signal),
      financeApi.listCategoryRules(tenantId, controller.signal),
    ])
      .then(([budgets, cashflow, recurring, savings, rules]) => {
        if (active) setData({ budgets, cashflow, recurring, savings, rules });
      })
      .catch((error) => {
        if (active && error.name !== "CanceledError") {
          setLoadError(errorCode(error));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [tenantId, month, reloadKey]);

  const idempotencyKey = (key, payload) => {
    const serialized = JSON.stringify(payload);
    const current = idempotencyKeys.current.get(key);
    if (current?.payload === serialized) return current.key;
    const created = makeIdempotencyKey();
    idempotencyKeys.current.set(key, { payload: serialized, key: created });
    return created;
  };

  const runAction = async (name, action, keyToClear) => {
    setBusy(name);
    setActionError("");
    setNotice("");
    try {
      await action();
      if (keyToClear) idempotencyKeys.current.delete(keyToClear);
      setNotice(text.success);
      setReloadKey((value) => value + 1);
    } catch (error) {
      setActionError(errorCode(error));
    } finally {
      setBusy("");
    }
  };

  const submitBudget = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (
      budgetAllocations.some(
        ({ categoryId, amount }) =>
          Boolean(categoryId) !== Boolean(amount.trim()),
      )
    ) {
      setActionError("FINANCE_BUDGET_ALLOCATION_INCOMPLETE");
      return;
    }
    const allocations = budgetAllocations
      .filter(({ categoryId, amount }) => categoryId && amount.trim())
      .map(({ categoryId, amount }) => ({ categoryId, amount: amount.trim() }));
    const payload = {
      name: String(form.get("name") || ""),
      period: month,
      amount: String(form.get("amount") || ""),
      currency: String(form.get("currency") || "").toUpperCase(),
      ...(allocations.length ? { allocations } : {}),
      ...(form.get("accountId")
        ? { accountId: String(form.get("accountId")) }
        : {}),
    };
    const key = idempotencyKey("budget", payload);
    void runAction(
      "budget",
      () => financeApi.createBudget(tenantId, payload, key),
      "budget",
    );
    event.currentTarget.reset();
  };

  const submitRecurring = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const kind = String(form.get("kind") || "");
    const payload = {
      name: String(form.get("name") || ""),
      kind,
      amount: String(form.get("amount") || ""),
      currency: String(form.get("currency") || "").toUpperCase(),
      frequency: String(form.get("frequency") || ""),
      startDate: String(form.get("startDate") || ""),
      ...(form.get("endDate") ? { endDate: String(form.get("endDate")) } : {}),
      ...(["income", "expense"].includes(kind) && form.get("categoryId")
        ? { categoryId: String(form.get("categoryId")) }
        : {}),
      ...(form.get("accountId")
        ? { accountId: String(form.get("accountId")) }
        : {}),
    };
    const key = idempotencyKey("recurring", payload);
    void runAction(
      "recurring",
      () => financeApi.createRecurring(tenantId, payload, key),
      "recurring",
    );
    event.currentTarget.reset();
  };

  const submitGoal = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      name: String(form.get("name") || ""),
      target: String(form.get("target") || ""),
      currency: String(form.get("currency") || "").toUpperCase(),
      ...(form.get("targetDate")
        ? { targetDate: String(form.get("targetDate")) }
        : {}),
      ...(form.get("accountId")
        ? { accountId: String(form.get("accountId")) }
        : {}),
    };
    const key = idempotencyKey("goal", payload);
    void runAction(
      "goal",
      () => financeApi.createSavingsGoal(tenantId, payload, key),
      "goal",
    );
    event.currentTarget.reset();
  };

  const submitContribution = (event, goal) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      amount: String(form.get("amount") || ""),
      date: String(form.get("date") || ""),
      ...(form.get("note") ? { note: String(form.get("note")) } : {}),
    };
    const keyName = `contribution-${goal.id}`;
    const key = idempotencyKey(keyName, payload);
    void runAction(
      keyName,
      () => financeApi.addSavingsContribution(tenantId, goal.id, payload, key),
      keyName,
    );
    event.currentTarget.reset();
  };

  const submitCategoryRule = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const conditions = ruleConditions.map((condition) => ({
      field: condition.field,
      operator: condition.operator,
      value: condition.value.trim(),
    }));
    if (conditions.some(({ value }) => !value)) {
      setActionError("FINANCE_CATEGORY_RULE_CONDITION_INVALID");
      return;
    }
    const payload = {
      name: String(form.get("ruleName") || "").trim(),
      priority: Number(form.get("priority")),
      categoryId: String(form.get("categoryId") || ""),
      conditions,
    };
    const key = idempotencyKey("category-rule", payload);
    void runAction(
      "category-rule",
      () => financeApi.createCategoryRule(tenantId, payload, key),
      "category-rule",
    );
    setRuleConditions([{ field: "description", operator: "contains", value: "" }]);
    event.currentTarget.reset();
  };

  const submitCategoryRuleEdit = (event, rule) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const conditions = rule.conditions.map((condition, index) => ({
      ...condition,
      value: String(form.get(`edit-condition-${index}`) ?? "").trim(),
    }));
    const payload = {
      name: String(form.get("name") || "").trim(),
      priority: Number(form.get("priority")),
      categoryId: String(form.get("categoryId") || ""),
      conditions,
    };
    void runAction(
      `edit-rule-${rule.id}`,
      () => financeApi.updateCategoryRule(tenantId, rule.id, payload),
    );
  };

  const previewCategoryRuleChanges = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const monthStart = `${month}-01`;
    const monthEnd = new Date(`${month}-01T00:00:00.000Z`);
    monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1);
    monthEnd.setUTCDate(0);
    const payload = {
      from: String(form.get("from") || monthStart),
      to: String(form.get("to") || monthEnd.toISOString().slice(0, 10)),
      ...(selectedRuleIds.length ? { ruleIds: selectedRuleIds } : {}),
      ...(form.get("accountId") ? { accountId: String(form.get("accountId")) } : {}),
      includeManual,
    };
    setBusy("rule-preview");
    setActionError("");
    setCategoryRulePreview(null);
    try {
      const preview = await financeApi.previewCategoryRules(tenantId, payload);
      setCategoryRulePreview({ ...preview, tenantId });
    } catch (error) {
      setActionError(errorCode(error));
    } finally {
      setBusy("");
    }
  };

  const budgets = data?.budgets?.budgets ?? [];
  const currencies = data?.cashflow?.currencies ?? [];
  const plans = data?.recurring?.plans ?? [];
  const occurrences = data?.recurring?.occurrences ?? [];
  const goals = data?.savings?.goals ?? [];
  const categoryRules = data?.rules?.rules ?? [];

  if (loading && !data) {
    return <p className="life-notice" role="status">{text.loading}</p>;
  }
  if (loadError && !data) {
    return (
      <section className="life-card life-finance-error" role="alert">
        <p>{text.loadError}</p>
        <code>{loadError}</code>
        <Button onClick={() => setReloadKey((value) => value + 1)} variant="secondary">
          {text.retry}
        </Button>
      </section>
    );
  }

  return (
    <section aria-labelledby="life-finance-planning-title" className="life-finance-planning">
      <header className="life-finance__section-heading">
        <div>
          <h2 id="life-finance-planning-title">{text.title}</h2>
          <p>{text.definitions}</p>
        </div>
        <TextField
          label={text.month}
          name="planning-month"
          onChange={(event) => setMonth(event.target.value)}
          type="month"
          value={month}
        />
      </header>

      <nav aria-label={text.title} className="life-finance-planning__tabs">
        {[
          ["budgets", text.budgets],
          ["cashflow", text.cashflow],
          ["recurring", text.recurring],
          ["goals", text.goals],
          ["rules", text.categoryRules],
        ].map(([key, label]) => (
          <button
            aria-current={section === key ? "page" : undefined}
            className={section === key ? "is-active" : ""}
            key={key}
            onClick={() => setSection(key)}
            type="button"
          >
            {label}
          </button>
        ))}
      </nav>

      {actionError && (
        <p className="life-finance__notice life-finance__notice--error" role="alert">
          {text.saveError} <code>{actionError}</code>
        </p>
      )}
      {notice && <p className="life-finance__notice" role="status">{notice}</p>}
      {loadError && data && (
        <p className="life-finance__notice life-finance__notice--error" role="alert">
          {text.loadError} <code>{loadError}</code>
        </p>
      )}

      {section === "budgets" && (
        <div className="life-finance-planning__content">
          {isOwner && (
            <form className="life-finance-form life-finance-planning__form" onSubmit={submitBudget}>
              <TextField label={text.name} name="name" required />
              <TextField inputMode="decimal" label={text.amount} name="amount" required />
              <TextField defaultValue={activeAccounts[0]?.currency || "EUR"} label={text.currency} maxLength={3} name="currency" required />
              <div className="life-finance-planning__allocations">
                <span className="life-field__label">{text.category}</span>
                {budgetAllocations.map((allocation, index) => (
                  <div className="life-finance-planning__allocation" key={allocation.key}>
                    <select
                      aria-label={text.category}
                      className="life-input"
                      onChange={(event) => setBudgetAllocations((current) =>
                        current.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, categoryId: event.target.value }
                            : item,
                        ),
                      )}
                      value={allocation.categoryId}
                    >
                      <option value="">{text.chooseCategory}</option>
                      {activeCategories.filter((category) => category.kind === "expense").map((category) => (
                        <option key={category.id} value={category.id}>{category.name}</option>
                      ))}
                    </select>
                    <TextField
                      aria-label={text.amount}
                      inputMode="decimal"
                      label={text.amount}
                      onChange={(event) => setBudgetAllocations((current) =>
                        current.map((item, itemIndex) =>
                          itemIndex === index
                            ? { ...item, amount: event.target.value }
                            : item,
                        ),
                      )}
                      value={allocation.amount}
                    />
                    <Button
                      onClick={() => setBudgetAllocations((current) =>
                        current.filter((_, itemIndex) => itemIndex !== index),
                      )}
                      variant="ghost"
                    >
                      {text.removeAllocation}
                    </Button>
                  </div>
                ))}
                <Button
                  onClick={() => setBudgetAllocations((current) => [
                    ...current,
                    {
                      key: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${current.length}`,
                      categoryId: "",
                      amount: "",
                    },
                  ])}
                  variant="secondary"
                >
                  {text.addAllocation}
                </Button>
              </div>
              <label className="life-field">
                <span className="life-field__label">{text.account}</span>
                <select className="life-input" name="accountId">
                  <option value="">{text.noAccount}</option>
                  {activeAccounts.map((account) => (
                    <option key={account.id} value={account.id}>{account.name} · {account.currency}</option>
                  ))}
                </select>
              </label>
              <Button disabled={busy === "budget"} type="submit">{text.createBudget}</Button>
            </form>
          )}
          {budgets.length ? budgets.map((budget) => (
            <article className="life-finance-panel life-finance-planning__card" key={budget.id}>
              <header>
                <div><h3>{budget.name}</h3><p>{budget.period} · {budget.currency}</p></div>
                <span>{budget.status}</span>
              </header>
              <dl className="life-finance-planning__values">
                <div><dt>{text.planned}</dt><dd>{formatFinanceMoney(budget.plannedMinor, budget.currency, locale)}</dd></div>
                <div><dt>{text.spent}</dt><dd>{formatFinanceMoney(budget.usage.spentMinor, budget.currency, locale)}</dd></div>
                <div><dt>{text.remaining}</dt><dd>{formatFinanceMoney(budget.usage.remainingMinor, budget.currency, locale)}</dd></div>
              </dl>
              <progress
                aria-label={text.spent}
                max="100"
                value={Math.min(Math.max(budget.usage.percentUsed ?? 0, 0), 100)}
              />
              {budget.usage.categories.length > 0 && (
                <ul className="life-finance-planning__list">
                  {budget.usage.categories.map((category) => (
                    <li key={category.categoryId}>
                      <span>{categoryNames.get(category.categoryId) || category.categoryId}</span>
                      <span>{formatFinanceMoney(category.spentMinor, budget.currency, locale)} / {formatFinanceMoney(category.plannedMinor, budget.currency, locale)}</span>
                    </li>
                  ))}
                </ul>
              )}
              {isOwner && budget.status === "active" && (
                <div className="life-finance-planning__actions">
                  <Button disabled={busy === `copy-${budget.id}`} onClick={() => {
                    const payload = { sourceId: budget.id, period: nextMonth(month) };
                    const key = idempotencyKey(`copy-${budget.id}`, payload);
                    void runAction(`copy-${budget.id}`, () => financeApi.copyBudget(tenantId, budget.id, nextMonth(month), key), `copy-${budget.id}`);
                  }} variant="secondary">{text.copyNext}</Button>
                  <Button disabled={busy === `archive-${budget.id}`} onClick={() => void runAction(`archive-${budget.id}`, () => financeApi.updateBudget(tenantId, budget.id, { status: "archived" }))} variant="ghost">{text.archive}</Button>
                </div>
              )}
            </article>
          )) : <p className="life-finance__empty">{text.noData}</p>}
        </div>
      )}

      {section === "cashflow" && (
        <div className="life-finance-planning__content">
          {currencies.length ? currencies.map((item) => (
            <article className="life-finance-panel life-finance-planning__card" key={item.currency}>
              <h3>{item.currency}</h3>
              <div className="life-finance-planning__columns">
                <section>
                  <h4>{text.actual}</h4>
                  <PlanningValue label={text.income} minor={item.actual.incomeMinor} currency={item.currency} locale={locale} />
                  <PlanningValue label={text.expenses} minor={-item.actual.expenseMinor} currency={item.currency} locale={locale} />
                  <PlanningValue label={text.transfersIn} minor={item.actual.transferInMinor} currency={item.currency} locale={locale} />
                  <PlanningValue label={text.transfersOut} minor={-item.actual.transferOutMinor} currency={item.currency} locale={locale} />
                  <PlanningValue label={text.net} minor={item.actual.netCashflowMinor} currency={item.currency} locale={locale} />
                  <p>{text.unclassified}: {item.actual.unclassifiedBankMovementCount}</p>
                  {item.actual.categories.length > 0 && (
                    <ul className="life-finance-planning__list">
                      {item.actual.categories.map((category) => (
                        <li key={category.categoryId}>
                          <span>{categoryNames.get(category.categoryId) || category.categoryId}</span>
                          <strong>{formatFinanceMoney(-category.amountMinor, item.currency, locale)}</strong>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
                <section>
                  <h4>{text.forecast}</h4>
                  <PlanningValue label={text.income} minor={item.forecast.incomeMinor} currency={item.currency} locale={locale} />
                  <PlanningValue label={text.expenses} minor={-item.forecast.expenseMinor} currency={item.currency} locale={locale} />
                  <PlanningValue label={text.forecastSavings} minor={-item.forecast.savingsContributionMinor} currency={item.currency} locale={locale} />
                  <PlanningValue label={text.forecastInvestments} minor={-item.forecast.investmentContributionMinor} currency={item.currency} locale={locale} />
                  <PlanningValue label={text.net} minor={item.forecast.disposableMinor} currency={item.currency} locale={locale} />
                </section>
              </div>
            </article>
          )) : <p className="life-finance__empty">{text.noData}</p>}
        </div>
      )}

      {section === "recurring" && (
        <div className="life-finance-planning__content">
          {isOwner && (
            <form className="life-finance-form life-finance-planning__form" onSubmit={submitRecurring}>
              <TextField label={text.recurringName} name="name" required />
              <label className="life-field"><span className="life-field__label">{text.kind}</span>
                <select
                  className="life-input"
                  name="kind"
                  onChange={(event) => setRecurringKind(event.target.value)}
                  value={recurringKind}
                >
                  <option value="expense">{text.expense}</option><option value="income">{text.incomeKind}</option><option value="savings">{text.saving}</option><option value="investment">{text.investment}</option>
                </select>
              </label>
              <TextField inputMode="decimal" label={text.amount} name="amount" required />
              <TextField defaultValue={activeAccounts[0]?.currency || "EUR"} label={text.currency} maxLength={3} name="currency" required />
              <label className="life-field"><span className="life-field__label">{text.frequency}</span>
                <select className="life-input" name="frequency">
                  <option value="monthly">{text.monthly}</option><option value="weekly">{text.weekly}</option><option value="quarterly">{text.quarterly}</option><option value="yearly">{text.yearly}</option>
                </select>
              </label>
              <TextField defaultValue={getFinanceDateKey()} label={text.startDate} name="startDate" required type="date" />
              <TextField label={text.endDate} name="endDate" type="date" />
              <label className="life-field"><span className="life-field__label">{text.category}</span>
                <select className="life-input" name="categoryId"><option value="">{text.chooseCategory}</option>
                  {activeCategories
                    .filter((category) => category.kind === recurringKind)
                    .map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
              </label>
              <label className="life-field"><span className="life-field__label">{text.account}</span>
                <select className="life-input" name="accountId"><option value="">{text.noAccount}</option>
                  {activeAccounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currency}</option>)}
                </select>
              </label>
              <Button disabled={busy === "recurring"} type="submit">{text.createRecurring}</Button>
            </form>
          )}
        </div>
      )}

      {section === "rules" && (
        <div className="life-finance-planning__content">
              {isOwner && (
                <form
                  className="life-finance-form life-finance-planning__form"
                  onSubmit={submitCategoryRule}
                >
                  <TextField label={text.ruleName} name="ruleName" required />
                  <TextField
                    defaultValue="100"
                    label={text.priority}
                    max="10000"
                    min="0"
                    name="priority"
                    required
                    type="number"
                  />
                  <label className="life-field">
                    <span className="life-field__label">{text.destinationCategory}</span>
                    <select className="life-input" name="categoryId" required>
                      <option value="">{text.chooseCategory}</option>
                      {activeCategories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name} · {category.kind}
                        </option>
                      ))}
                    </select>
                  </label>
                  <fieldset className="life-finance-planning__allocations">
                    <legend>{text.condition} (AND)</legend>
                    {ruleConditions.map((condition, index) => (
                      <div className="life-finance-planning__allocation" key={`new-rule-${index}`}>
                        <select
                          aria-label={text.condition}
                          className="life-input"
                          onChange={(event) => {
                            const field = event.target.value;
                            const operator = field === "description"
                              ? "contains"
                              : field === "counterparty"
                                ? "contains"
                                : "equals";
                            setRuleConditions((current) => current.map((item, itemIndex) =>
                              itemIndex === index
                                ? { field, operator, value: "" }
                                : item,
                            ));
                          }}
                          value={condition.field}
                        >
                          <option value="description">{text.fieldDescription}</option>
                          <option value="counterparty">{text.fieldCounterparty}</option>
                          <option value="accountId">{text.fieldAccount}</option>
                          <option value="origin">{text.fieldOrigin}</option>
                        </select>
                        <select
                          aria-label={text.condition}
                          className="life-input"
                          onChange={(event) => setRuleConditions((current) => current.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, operator: event.target.value } : item,
                          ))}
                          value={condition.operator}
                        >
                          {(condition.field === "description"
                            ? ["contains", "exact"]
                            : [condition.field === "counterparty" ? "contains" : "equals"]
                          ).map((operator) => <option key={operator} value={operator}>{text[operator]}</option>)}
                        </select>
                        {condition.field === "accountId" ? (
                          <select
                            aria-label={text.fieldAccount}
                            className="life-input"
                            onChange={(event) => setRuleConditions((current) => current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, value: event.target.value } : item,
                            ))}
                            value={condition.value}
                          >
                            <option value="">{text.noAccount}</option>
                            {activeAccounts.map((account) => (
                              <option key={account.id} value={account.id}>{account.name}</option>
                            ))}
                          </select>
                        ) : condition.field === "origin" ? (
                          <select
                            aria-label={text.fieldOrigin}
                            className="life-input"
                            onChange={(event) => setRuleConditions((current) => current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, value: event.target.value } : item,
                            ))}
                            value={condition.value}
                          >
                            <option value="">—</option>
                            <option value="manual">{text.originManual}</option>
                            <option value="import">{text.originImport}</option>
                            <option value="bank_sync">{text.originBankSync}</option>
                          </select>
                        ) : (
                          <TextField
                            aria-label={text.condition}
                            label={text.condition}
                            maxLength={160}
                            name={`rule-condition-${index}`}
                            onChange={(event) => setRuleConditions((current) => current.map((item, itemIndex) =>
                              itemIndex === index ? { ...item, value: event.target.value } : item,
                            ))}
                            required
                            value={condition.value}
                          />
                        )}
                        {index > 0 && (
                          <Button
                            onClick={() => setRuleConditions((current) =>
                              current.filter((_, itemIndex) => itemIndex !== index),
                            )}
                            variant="ghost"
                          >
                            {text.removeAllocation}
                          </Button>
                        )}
                      </div>
                    ))}
                    <Button
                      disabled={ruleConditions.length >= 5}
                      onClick={() => setRuleConditions((current) => [
                        ...current,
                        { field: "description", operator: "contains", value: "" },
                      ])}
                      variant="secondary"
                    >
                      {text.addCondition}
                    </Button>
                  </fieldset>
                  <Button disabled={busy === "category-rule"} type="submit">{text.createRule}</Button>
                </form>
              )}
              {categoryRules.map((rule) => (
                <article className="life-finance-panel life-finance-planning__card" key={rule.id}>
                  {isOwner ? (
                    <form
                      className="life-finance-form"
                      onSubmit={(event) => submitCategoryRuleEdit(event, rule)}
                    >
                      <TextField defaultValue={rule.name} label={text.ruleName} name="name" required />
                      <TextField
                        defaultValue={rule.priority}
                        label={text.priority}
                        max="10000"
                        min="0"
                        name="priority"
                        required
                        type="number"
                      />
                      <label className="life-field">
                        <span className="life-field__label">{text.destinationCategory}</span>
                        <select className="life-input" defaultValue={rule.categoryId} name="categoryId">
                          {activeCategories.filter((category) => category.kind === rule.kind).map((category) => (
                            <option key={category.id} value={category.id}>{category.name}</option>
                          ))}
                        </select>
                      </label>
                      <fieldset className="life-finance-planning__allocations">
                        <legend>{text.condition} (AND)</legend>
                        {rule.conditions.map((condition, index) => (
                          <TextField
                            key={`${rule.id}-${index}`}
                            defaultValue={condition.value}
                            label={`${text[`field${condition.field[0].toUpperCase()}${condition.field.slice(1)}`] || condition.field} · ${text[condition.operator]}`}
                            maxLength={160}
                            name={`edit-condition-${index}`}
                            required
                          />
                        ))}
                      </fieldset>
                      <Button disabled={busy === `edit-rule-${rule.id}`} type="submit">{text.saveRule}</Button>
                      <Button
                        disabled={busy === `toggle-rule-${rule.id}`}
                        onClick={() => void runAction(
                          `toggle-rule-${rule.id}`,
                          () => financeApi.updateCategoryRule(tenantId, rule.id, { active: !rule.active }),
                        )}
                        type="button"
                        variant="secondary"
                      >
                        {rule.active ? text.deactivate : text.activate}
                      </Button>
                    </form>
                  ) : (
                    <>
                      <h3>{rule.name}</h3>
                      <p>{rule.active ? text.activate : text.deactivate} · {text.priority}: {rule.priority}</p>
                    </>
                  )}
                </article>
              ))}
              {isOwner && (
                <form
                  className="life-finance-form life-finance-planning__form"
                  onSubmit={previewCategoryRuleChanges}
                >
                  <h3>{text.previewReclassification}</h3>
                  <p>{text.previewLimit}</p>
                  <TextField defaultValue={`${month}-01`} label={text.fromDate} name="from" required type="date" />
                  <TextField
                    defaultValue={(() => {
                      const end = new Date(`${month}-01T00:00:00.000Z`);
                      end.setUTCMonth(end.getUTCMonth() + 1);
                      end.setUTCDate(0);
                      return end.toISOString().slice(0, 10);
                    })()}
                    label={text.toDate}
                    name="to"
                    required
                    type="date"
                  />
                  <label className="life-field">
                    <span className="life-field__label">{text.categoryRules}</span>
                    <select
                      className="life-input"
                      multiple
                      onChange={(event) => setSelectedRuleIds(
                        [...event.target.selectedOptions].map((option) => option.value),
                      )}
                      value={selectedRuleIds}
                    >
                      {categoryRules.filter((rule) => rule.active).map((rule) => (
                        <option key={rule.id} value={rule.id}>{rule.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="life-field">
                    <span className="life-field__label">{text.account}</span>
                    <select className="life-input" name="accountId">
                      <option value="">{text.noAccount}</option>
                      {activeAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
                    </select>
                  </label>
                  <label className="life-field">
                    <input
                      checked={includeManual}
                      onChange={(event) => setIncludeManual(event.target.checked)}
                      type="checkbox"
                    />
                    <span className="life-field__label">{text.includeManual}</span>
                  </label>
                  <Button disabled={busy === "rule-preview"} type="submit">{text.previewReclassification}</Button>
                </form>
              )}
              {visibleCategoryRulePreview && (
                <article className="life-finance-panel life-finance-planning__card" aria-live="polite">
                  <h3>{text.previewReclassification}</h3>
                  {visibleCategoryRulePreview.changes.length ? (
                    <div className="life-table-scroll">
                      <table className="life-table">
                        <thead><tr>
                          <th>{text.fromDate}</th>
                          <th>{text.description}</th>
                          <th>{text.previousCategory}</th>
                          <th>{text.proposedCategory}</th>
                          <th>{text.rule}</th>
                        </tr></thead>
                        <tbody>
                          {visibleCategoryRulePreview.changes.map((change) => (
                            <tr key={change.transactionId}>
                              <td>{change.bookingDate}</td>
                              <td>{change.description}</td>
                              <td>{change.previousCategoryId || "—"}</td>
                              <td>{categoryNames.get(change.proposedCategoryId) || change.proposedCategoryId}</td>
                              <td>{change.ruleName}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : <p>{text.noPreviewChanges}</p>}
                  {visibleCategoryRulePreview.changes.length > 0 && (
                    <Button
                      disabled={busy === "rule-confirm"}
                      onClick={() => void runAction(
                        "rule-confirm",
                        async () => {
                          const result = await financeApi.confirmCategoryRules(
                            tenantId,
                            visibleCategoryRulePreview.id,
                            makeIdempotencyKey(),
                          );
                          setCategoryRulePreview(null);
                          setNotice(`${text.changed}: ${result.updated}`);
                        },
                      )}
                    >
                      {text.confirmReclassification}
                    </Button>
                  )}
                </article>
              )}
        </div>
      )}
      {section === "recurring" && (
        <div className="life-finance-planning__content">
          {plans.length > 0 && <ul className="life-finance-planning__list">
            {plans.map((plan) => (
              <li key={plan.id}>
                <span><strong>{plan.name}</strong><small>{plan.kind} · {plan.frequency} · {formatFinanceMoney(plan.amountMinor, plan.currency, locale)}</small></span>
                {isOwner && plan.status !== "archived" && <Button disabled={busy === `plan-${plan.id}`} onClick={() => void runAction(`plan-${plan.id}`, () => financeApi.updateRecurring(tenantId, plan.id, { status: plan.status === "active" ? "paused" : "active" }))} variant="ghost">{plan.status === "active" ? text.pause : text.resume}</Button>}
              </li>
            ))}
          </ul>}
          {occurrences.length ? occurrences.map((occurrence) => {
            const matches = getMatchingTransactions(occurrence, transactions);
            return (
              <article className="life-finance-panel life-finance-planning__card" key={`${occurrence.planId}-${occurrence.date}`}>
                <header><div><h3>{occurrence.planName}</h3><p>{formatFinanceDate(occurrence.date, locale)} · {formatFinanceMoney(occurrence.amountMinor, occurrence.currency, locale)}</p></div><span>{text[occurrence.status] || occurrence.status}</span></header>
                {isOwner && ["expected", "late"].includes(occurrence.status) && (
                  <div className="life-finance-planning__actions">
                    {matches.length ? (
                      <form className="life-finance-planning__link-form" onSubmit={(event) => {
                        event.preventDefault();
                        const transactionId = String(new FormData(event.currentTarget).get("transactionId") || "");
                        if (!transactionId) return;
                        const payload = { planId: occurrence.planId, date: occurrence.date, transactionId };
                        const keyName = `record-${occurrence.planId}-${occurrence.date}`;
                        const key = idempotencyKey(keyName, payload);
                        void runAction(keyName, () => financeApi.recordRecurringOccurrence(tenantId, occurrence.planId, occurrence.date, transactionId, key), keyName);
                      }}>
                        <select aria-label={text.selectMovement} className="life-input" name="transactionId" required>
                          {matches.map((transaction) => <option key={transaction.id} value={transaction.id}>{transaction.description} · {transaction.currency}</option>)}
                        </select>
                        <Button disabled={busy === `record-${occurrence.planId}-${occurrence.date}`} type="submit" variant="secondary">{text.record}</Button>
                      </form>
                    ) : <p>{text.noMatchingMovement}</p>}
                    <Button disabled={busy === `skip-${occurrence.planId}-${occurrence.date}`} onClick={() => {
                      const keyName = `skip-${occurrence.planId}-${occurrence.date}`;
                      const payload = { planId: occurrence.planId, date: occurrence.date };
                      const key = idempotencyKey(keyName, payload);
                      void runAction(keyName, () => financeApi.skipRecurringOccurrence(tenantId, occurrence.planId, occurrence.date, "", key), keyName);
                    }} variant="ghost">{text.skip}</Button>
                  </div>
                )}
              </article>
            );
          }) : <p className="life-finance__empty">{text.noData}</p>}
        </div>
      )}

      {section === "goals" && (
        <div className="life-finance-planning__content">
          {isOwner && (
            <form className="life-finance-form life-finance-planning__form" onSubmit={submitGoal}>
              <TextField label={text.goalsTitle} name="name" required />
              <TextField inputMode="decimal" label={text.target} name="target" required />
              <TextField defaultValue={activeAccounts[0]?.currency || "EUR"} label={text.currency} maxLength={3} name="currency" required />
              <TextField label={text.targetDate} name="targetDate" type="date" />
              <label className="life-field"><span className="life-field__label">{text.account}</span>
                <select className="life-input" name="accountId"><option value="">{text.noAccount}</option>
                  {activeAccounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currency}</option>)}
                </select>
              </label>
              <Button disabled={busy === "goal"} type="submit">{text.createGoal}</Button>
            </form>
          )}
          {goals.length ? goals.map((goal) => (
            <article className="life-finance-panel life-finance-planning__card" key={goal.id}>
              <header><div><h3>{goal.name}</h3><p>{goal.status} · {goal.projection.status === "estimated" ? formatFinanceDate(goal.projection.estimatedDate, locale) : goal.projection.status}</p></div><strong>{goal.progressPercent}%</strong></header>
              <progress aria-label={text.progress} max="100" value={Math.min(goal.progressPercent, 100)} />
              <dl className="life-finance-planning__values">
                <div><dt>{text.progress}</dt><dd>{formatFinanceMoney(goal.accumulatedMinor, goal.currency, locale)} / {formatFinanceMoney(goal.targetMinor, goal.currency, locale)}</dd></div>
                <div><dt>{text.remaining}</dt><dd>{formatFinanceMoney(goal.remainingMinor, goal.currency, locale)}</dd></div>
                {goal.requiredMonthlyMinor !== null && <div><dt>{text.neededMonthly}</dt><dd>{formatFinanceMoney(goal.requiredMonthlyMinor, goal.currency, locale)}</dd></div>}
              </dl>
              {isOwner && goal.status === "active" && (
                <details>
                  <summary>{text.addContribution}</summary>
                  <form className="life-finance-form" onSubmit={(event) => submitContribution(event, goal)}>
                    <TextField inputMode="decimal" label={text.amount} name="amount" required />
                    <TextField defaultValue={getFinanceDateKey()} label={text.contributionDate} name="date" required type="date" />
                    <TextField label={text.note} name="note" />
                    <Button disabled={busy === `contribution-${goal.id}`} type="submit">{text.addContribution}</Button>
                  </form>
                </details>
              )}
              {isOwner && goal.status === "active" && (
                <Button
                  disabled={goal.remainingMinor > 0 || busy === `complete-${goal.id}`}
                  onClick={() => void runAction(`complete-${goal.id}`, () => financeApi.updateSavingsGoal(tenantId, goal.id, { status: "completed" }))}
                  variant="ghost"
                  title={goal.remainingMinor > 0 ? text.completeUnavailable : undefined}
                >
                  {text.complete}
                </Button>
              )}
              {goal.contributions.length > 0 && (
                <ul className="life-finance-planning__list">
                  {goal.contributions.map((contribution) => (
                    <li key={contribution.id}><span>{formatFinanceDate(contribution.date, locale)}{contribution.note ? ` · ${contribution.note}` : ""}</span><strong>{formatFinanceMoney(contribution.amountMinor, contribution.currency, locale)}</strong></li>
                  ))}
                </ul>
              )}
            </article>
          )) : <p className="life-finance__empty">{text.noData}</p>}
        </div>
      )}
    </section>
  );
};

const PlanningValue = ({ label, minor, currency, locale }) => (
  <p className="life-finance-planning__value">
    <span>{label}</span>
    <strong>{formatFinanceMoney(minor, currency, locale)}</strong>
  </p>
);

PlanningValue.propTypes = {
  label: PropTypes.string.isRequired,
  minor: PropTypes.number.isRequired,
  currency: PropTypes.string.isRequired,
  locale: PropTypes.string.isRequired,
};

FinancePlanningPanel.propTypes = {
  tenantId: PropTypes.string,
  isOwner: PropTypes.bool.isRequired,
  categories: PropTypes.arrayOf(PropTypes.object).isRequired,
  accounts: PropTypes.arrayOf(PropTypes.object).isRequired,
  transactions: PropTypes.arrayOf(PropTypes.object).isRequired,
};

export default FinancePlanningPanel;
