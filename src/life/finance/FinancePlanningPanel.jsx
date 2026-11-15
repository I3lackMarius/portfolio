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
    ])
      .then(([budgets, cashflow, recurring, savings]) => {
        if (active) setData({ budgets, cashflow, recurring, savings });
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

  const budgets = data?.budgets?.budgets ?? [];
  const currencies = data?.cashflow?.currencies ?? [];
  const plans = data?.recurring?.plans ?? [];
  const occurrences = data?.recurring?.occurrences ?? [];
  const goals = data?.savings?.goals ?? [];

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
