import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import i18next from "i18next";
import { Button, DataTable, MetricCard, Modal, ModuleTheme, TextField } from "../components/index.js";
import { useLife } from "../LifeProvider.jsx";
import FinanceImportPanel from "./FinanceImportPanel.jsx";
import { BankingPage } from "./banking/BankingPage.jsx";
import { BankReviewPanel } from "./banking/BankReviewPanel.jsx";
import FinancePlanningPanel from "./FinancePlanningPanel.jsx";
import FinanceNetWorthPanel from "./FinanceNetWorthPanel.jsx";
import FinanceInvestmentsPanel from "./FinanceInvestmentsPanel.jsx";
import FinanceAnalyticsPanel from "./FinanceAnalyticsPanel.jsx";
import { financeApi } from "./financeApi.js";
import {
  financeMinorToDecimalInput,
  formatFinanceDate,
  formatFinanceMoney,
  getFinanceDateKey,
} from "./financeFormatting.js";
import "./finance.css";

const textByLocale = {
  en: {
    title: "Finance",
    subtitle: "A clear view of your accounts and recorded movements.",
    overview: "Overview",
    movements: "Movements",
    accounts: "Accounts",
    review: "Review",
    import: "Import",
    banking: "Banking",
    planning: "Planning",
    netWorth: "Net worth",
    investments: "Investments",
    analysis: "Analysis",
    addAccount: "Add account",
    addMovement: "Add movement",
    addTransfer: "Transfer",
    addCategory: "Add category",
    balance: "Balance",
    balanceUnavailable: "Balance unavailable",
    openingBalanceNeeded: "Add an opening balance to calculate this account.",
    partialBalance: "Partial total",
    monthlyReport: "Monthly report",
    income: "Income",
    expenses: "Expenses",
    net: "Net movement",
    recentMovements: "Latest movements",
    spendingByCategory: "Expenses by category",
    noMovements: "No movements recorded for this period.",
    noCategories: "No categorized expenses for this period.",
    noAccounts: "No accounts yet. Add an account to start recording balances.",
    noAccountsForMovement: "Create an account before adding a movement.",
    accountName: "Account name",
    accountType: "Account type",
    currency: "Currency",
    openingBalance: "Opening balance (optional)",
    openingDate: "Opening date",
    checking: "Checking",
    savings: "Savings",
    paymentCard: "Payment card",
    cash: "Cash",
    amount: "Amount",
    description: "Description",
    date: "Date",
    kind: "Type",
    category: "Category",
    counterparty: "Payee or source (optional)",
    chooseAccount: "Choose account",
    chooseCategory: "No category",
    save: "Save",
    cancel: "Cancel",
    close: "Close",
    archive: "Archive",
    restore: "Restore",
    active: "Active",
    archived: "Archived",
    booked: "Recorded",
    reversed: "Reversed",
    accountCreated: "Account created.",
    movementCreated: "Movement recorded.",
    transferCreated: "Transfer recorded.",
    categoryCreated: "Category created.",
    movementReversed: "Movement reversed.",
    movementCorrected: "Movement reversed and corrected.",
    reverse: "Reverse",
    correct: "Correct",
    reverseTitle: "Reverse movement",
    correctTitle: "Correct movement",
    reverseConfirm: "This creates a linked reversal; the original is preserved.",
    unavailable: "Unavailable",
    loadMore: "Load more",
    loading: "Loading Finance data…",
    loadError: "Finance data could not be loaded.",
    writeError: "The change could not be saved.",
    tryAgain: "Try again",
    transferFrom: "From account",
    transferTo: "To account",
    sourceAmount: "Amount debited",
    destinationAmount: "Amount credited",
    feeAmount: "Fee (optional)",
    feeTreatment: "Fee handling",
    feeIncluded: "Included in the debit",
    feeSeparate: "Recorded as a separate expense",
    transferNotice:
      "For same-currency transfers, the debit, credit and fee must reconcile exactly.",
    incomeKind: "Income",
    expenseKind: "Expense",
    customCategoryName: "Category name",
    account: "Account",
    status: "Status",
    action: "Action",
    typeIncome: "Income",
    typeExpense: "Expense",
    typeTransfer: "Transfer",
    categorySystem: "System",
    notAvailableYet: "Not available in this milestone",
    noFakeData: "No sample or placeholder financial data is shown.",
    balanceAsOf: "Balance as of",
  },
  it: {
    title: "Finanze",
    subtitle: "Una vista chiara dei tuoi conti e dei movimenti registrati.",
    overview: "Panoramica",
    movements: "Movimenti",
    accounts: "Conti",
    review: "Da controllare",
    import: "Importa",
    banking: "Banche",
    planning: "Pianificazione",
    netWorth: "Patrimonio netto",
    investments: "Investimenti",
    analysis: "Analisi",
    addAccount: "Aggiungi conto",
    addMovement: "Aggiungi movimento",
    addTransfer: "Trasferimento",
    addCategory: "Aggiungi categoria",
    balance: "Saldo",
    balanceUnavailable: "Saldo non disponibile",
    openingBalanceNeeded: "Aggiungi un saldo iniziale per calcolare questo conto.",
    partialBalance: "Totale parziale",
    monthlyReport: "Report mensile",
    income: "Entrate",
    expenses: "Uscite",
    net: "Movimento netto",
    recentMovements: "Ultimi movimenti",
    spendingByCategory: "Uscite per categoria",
    noMovements: "Nessun movimento registrato in questo periodo.",
    noCategories: "Nessuna uscita categorizzata in questo periodo.",
    noAccounts: "Nessun conto. Aggiungi un conto per iniziare a registrare i saldi.",
    noAccountsForMovement: "Crea un conto prima di aggiungere un movimento.",
    accountName: "Nome del conto",
    accountType: "Tipo di conto",
    currency: "Valuta",
    openingBalance: "Saldo iniziale (facoltativo)",
    openingDate: "Data del saldo iniziale",
    checking: "Conto corrente",
    savings: "Risparmio",
    paymentCard: "Carta di pagamento",
    cash: "Contanti",
    amount: "Importo",
    description: "Descrizione",
    date: "Data",
    kind: "Tipo",
    category: "Categoria",
    counterparty: "Beneficiario o fonte (facoltativo)",
    chooseAccount: "Scegli un conto",
    chooseCategory: "Nessuna categoria",
    save: "Salva",
    cancel: "Annulla",
    close: "Chiudi",
    archive: "Archivia",
    restore: "Ripristina",
    active: "Attivo",
    archived: "Archiviato",
    booked: "Registrato",
    reversed: "Stornato",
    accountCreated: "Conto creato.",
    movementCreated: "Movimento registrato.",
    transferCreated: "Trasferimento registrato.",
    categoryCreated: "Categoria creata.",
    movementReversed: "Movimento stornato.",
    movementCorrected: "Movimento stornato e corretto.",
    reverse: "Storna",
    correct: "Correggi",
    reverseTitle: "Storna movimento",
    correctTitle: "Correggi movimento",
    reverseConfirm: "Verrà creato uno storno collegato; il movimento originale sarà conservato.",
    unavailable: "Non disponibile",
    loadMore: "Carica altri",
    loading: "Caricamento dati Finance…",
    loadError: "Impossibile caricare i dati Finance.",
    writeError: "Impossibile salvare la modifica.",
    tryAgain: "Riprova",
    transferFrom: "Conto di origine",
    transferTo: "Conto di destinazione",
    sourceAmount: "Importo addebitato",
    destinationAmount: "Importo accreditato",
    feeAmount: "Commissione (facoltativa)",
    feeTreatment: "Gestione commissione",
    feeIncluded: "Inclusa nell'addebito",
    feeSeparate: "Registrata come uscita separata",
    transferNotice:
      "Nei trasferimenti nella stessa valuta, addebito, accredito e commissione devono quadrare esattamente.",
    incomeKind: "Entrata",
    expenseKind: "Uscita",
    customCategoryName: "Nome categoria",
    account: "Conto",
    status: "Stato",
    action: "Azione",
    typeIncome: "Entrata",
    typeExpense: "Uscita",
    typeTransfer: "Trasferimento",
    categorySystem: "Sistema",
    notAvailableYet: "Non disponibile in questa milestone",
    noFakeData: "Non vengono mostrati dati finanziari dimostrativi o segnaposto.",
    balanceAsOf: "Saldo al",
  },
};

const getText = () =>
  textByLocale[i18next.language?.startsWith("it") ? "it" : "en"];

const newIdempotencyKey = () => {
  if (!globalThis.crypto?.randomUUID) {
    throw new Error("Secure idempotency keys are not available in this browser.");
  }
  return globalThis.crypto.randomUUID();
};

const formatApiError = (error) =>
  error?.response?.data?.code || error?.message || "FINANCE_REQUEST_FAILED";

const EMPTY_FINANCE_LIST = Object.freeze([]);

const accountTypeLabel = (type, text) =>
  ({
    checking: text.checking,
    savings: text.savings,
    payment_card: text.paymentCard,
    cash: text.cash,
  })[type] ?? type;

const categoryLabel = (category, locale) =>
  locale === "it-IT" && category.nameIt ? category.nameIt : category.name;

const transactionTypeLabel = (transaction, text) => {
  if (transaction.transferRole) return text.typeTransfer;
  return transaction.cashflowKind === "income"
    ? text.typeIncome
    : text.typeExpense;
};

const FinancePage = () => {
  const { selectedTenantId, context } = useLife();
  const text = getText();
  const locale = i18next.language?.startsWith("it") ? "it-IT" : "en-GB";
  const [activeView, setActiveView] = useState("overview");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [pendingAction, setPendingAction] = useState("");
  const [modal, setModal] = useState("");
  const [selectedTransaction, setSelectedTransaction] = useState(null);
  const [movementKind, setMovementKind] = useState("expense");
  const [correctionKind, setCorrectionKind] = useState("expense");
  const idempotencyRef = useRef(new Map());
  const activeFinanceTabRef = useRef(null);
  const isOwner = context?.membership?.role === "owner";

  useEffect(() => {
    const revealActiveTab = () =>
      activeFinanceTabRef.current?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
    revealActiveTab();
    window.addEventListener("resize", revealActiveTab);
    return () => window.removeEventListener("resize", revealActiveTab);
  }, [activeView]);

  const reload = useCallback(() => {
    setReloadKey((current) => current + 1);
  }, []);

  useEffect(() => {
    if (!selectedTenantId) {
      setLoading(false);
      setData(null);
      return undefined;
    }

    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setLoadError("");

    financeApi
      .load(selectedTenantId, {
        asOf: getFinanceDateKey(),
        signal: controller.signal,
      })
      .then((result) => {
        if (active) setData(result);
      })
      .catch((error) => {
        if (active && error.name !== "CanceledError") {
          setLoadError(formatApiError(error));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedTenantId, reloadKey]);

  const categories = data?.categories ?? EMPTY_FINANCE_LIST;
  const activeCategories = useMemo(
    () => categories.filter((category) => category.status === "active"),
    [categories],
  );
  const accounts = data?.accounts ?? EMPTY_FINANCE_LIST;
  const activeAccounts = useMemo(
    () => accounts.filter((account) => account.status === "active"),
    [accounts],
  );
  const transactions = data?.transactions ?? [];
  const accountsById = useMemo(
    () => new Map(accounts.map((account) => [account.id, account])),
    [accounts],
  );
  const categoriesById = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories],
  );

  const getIdempotencyKey = (formName, payload) => {
    const serialized = JSON.stringify(payload);
    const stored = idempotencyRef.current.get(formName);
    if (stored?.payload === serialized) return stored.key;
    const key = newIdempotencyKey();
    idempotencyRef.current.set(formName, { key, payload: serialized });
    return key;
  };

  const clearIdempotencyKey = (formName) => {
    idempotencyRef.current.delete(formName);
  };

  const runAction = async (name, action, successMessage) => {
    setPendingAction(name);
    setActionError("");
    setNotice("");
    try {
      await action();
      setNotice(successMessage);
      setModal("");
      setSelectedTransaction(null);
      reload();
    } catch (error) {
      setActionError(formatApiError(error));
    } finally {
      setPendingAction("");
    }
  };

  const submitAccount = (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const payload = {
      name: String(formData.get("name") || ""),
      type: String(formData.get("type") || ""),
      currency: String(formData.get("currency") || "").toUpperCase(),
    };
    const openingBalance = String(formData.get("openingBalance") || "").trim();
    const openingDate = String(formData.get("openingDate") || "");
    if (openingBalance || openingDate) {
      payload.openingBalance = openingBalance;
      payload.openingDate = openingDate;
    }
    const key = getIdempotencyKey("account", payload);
    void runAction(
      "account",
      async () => {
        await financeApi.createAccount(selectedTenantId, payload, key);
        clearIdempotencyKey("account");
      },
      text.accountCreated,
    );
  };

  const submitMovement = (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const payload = {
      accountId: String(formData.get("accountId") || ""),
      amount: String(formData.get("amount") || ""),
      kind: String(formData.get("kind") || ""),
      description: String(formData.get("description") || ""),
      bookingDate: String(formData.get("bookingDate") || ""),
    };
    const categoryId = String(formData.get("categoryId") || "");
    const counterparty = String(formData.get("counterparty") || "").trim();
    if (categoryId) payload.categoryId = categoryId;
    if (counterparty) payload.counterparty = counterparty;
    const key = getIdempotencyKey("movement", payload);
    void runAction(
      "movement",
      async () => {
        await financeApi.createTransaction(selectedTenantId, payload, key);
        clearIdempotencyKey("movement");
      },
      text.movementCreated,
    );
  };

  const submitTransfer = (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const payload = {
      sourceAccountId: String(formData.get("sourceAccountId") || ""),
      destinationAccountId: String(formData.get("destinationAccountId") || ""),
      sourceAmount: String(formData.get("sourceAmount") || ""),
      destinationAmount: String(formData.get("destinationAmount") || ""),
      bookingDate: String(formData.get("bookingDate") || ""),
    };
    const feeAmount = String(formData.get("feeAmount") || "").trim();
    const feeTreatment = String(formData.get("feeTreatment") || "");
    if (feeAmount) {
      payload.feeAmount = feeAmount;
      payload.feeTreatment = feeTreatment;
    }
    const key = getIdempotencyKey("transfer", payload);
    void runAction(
      "transfer",
      async () => {
        await financeApi.createTransfer(selectedTenantId, payload, key);
        clearIdempotencyKey("transfer");
      },
      text.transferCreated,
    );
  };

  const submitCategory = (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const payload = {
      name: String(formData.get("name") || ""),
      kind: String(formData.get("kind") || ""),
    };
    const key = getIdempotencyKey("category", payload);
    void runAction(
      "category",
      async () => {
        await financeApi.createCategory(selectedTenantId, payload, key);
        clearIdempotencyKey("category");
      },
      text.categoryCreated,
    );
  };

  const loadMore = async () => {
    if (!data?.nextCursor || !selectedTenantId) return;
    setPendingAction("load-more");
    setActionError("");
    try {
      const page = await financeApi.loadMoreTransactions(
        selectedTenantId,
        data.nextCursor,
      );
      setData((current) => ({
        ...current,
        transactions: [...current.transactions, ...page.transactions],
        nextCursor: page.nextCursor,
      }));
    } catch (error) {
      setActionError(formatApiError(error));
    } finally {
      setPendingAction("");
    }
  };

  const archiveAccount = (account) => {
    const status = account.status === "active" ? "archived" : "active";
    void runAction(
      `account-${account.id}`,
      () =>
        financeApi.updateAccount(selectedTenantId, account.id, { status }),
      status === "active" ? text.restore : text.archive,
    );
  };

  const openReverse = (transaction) => {
    setSelectedTransaction(transaction);
    setModal("reverse");
    setActionError("");
  };

  const openCorrect = (transaction) => {
    setSelectedTransaction(transaction);
    setCorrectionKind(transaction.cashflowKind || "expense");
    setModal("correct");
    setActionError("");
  };

  const submitReverse = (event) => {
    event.preventDefault();
    if (!selectedTransaction) return;
    const formData = new FormData(event.currentTarget);
    const payload = {
      bookingDate: String(formData.get("bookingDate") || ""),
    };
    const key = getIdempotencyKey(
      `reverse-${selectedTransaction.id}`,
      payload,
    );
    void runAction(
      "reverse-transaction",
      async () => {
        await financeApi.reverseTransaction(
          selectedTenantId,
          selectedTransaction.id,
          payload,
          key,
        );
        clearIdempotencyKey(`reverse-${selectedTransaction.id}`);
      },
      text.movementReversed,
    );
  };

  const submitCorrection = (event) => {
    event.preventDefault();
    if (!selectedTransaction) return;
    const formData = new FormData(event.currentTarget);
    const payload = {
      amount: String(formData.get("amount") || ""),
      kind: String(formData.get("kind") || ""),
      description: String(formData.get("description") || ""),
      bookingDate: String(formData.get("bookingDate") || ""),
    };
    const categoryId = String(formData.get("categoryId") || "");
    if (categoryId) payload.categoryId = categoryId;
    const key = getIdempotencyKey(
      `correct-${selectedTransaction.id}`,
      payload,
    );
    void runAction(
      "correct-transaction",
      async () => {
        await financeApi.correctTransaction(
          selectedTenantId,
          selectedTransaction.id,
          payload,
          key,
        );
        clearIdempotencyKey(`correct-${selectedTransaction.id}`);
      },
      text.movementCorrected,
    );
  };

  const currencyTotals = data?.summary?.balancesByCurrency ?? [];
  const cashflow = data?.summary?.cashflow ?? [];
  const selectedSummary = data?.summary;

  if (loading && !data) {
    return (
      <p className="life-notice" role="status">
        {text.loading}
      </p>
    );
  }
  if (loadError && !data) {
    return (
      <section className="life-card life-finance-error" role="alert">
        <p>{text.loadError}</p>
        <code>{loadError}</code>
        <Button onClick={reload} variant="secondary">
          {text.tryAgain}
        </Button>
      </section>
    );
  }

  return (
    <ModuleTheme
      as="section"
      className="life-page life-finance"
      module="finance"
    >
      <header className="life-finance__header">
        <div>
          <p className="life-eyebrow">Life2.0</p>
          <h1>{text.title}</h1>
          <p className="life-page-heading__description">{text.subtitle}</p>
        </div>
        <div className="life-finance__header-actions">
          {isOwner && (
            <>
              <Button
                onClick={() => {
                  setActionError("");
                  setModal("movement");
                }}
                variant="secondary"
              >
                {text.addMovement}
              </Button>
              <Button
                onClick={() => {
                  setActionError("");
                  setModal("account");
                }}
              >
                {text.addAccount}
              </Button>
            </>
          )}
        </div>
      </header>

      <nav aria-label="Finance navigation" className="life-finance-tabs">
        {[
          ["overview", text.overview],
          ["movements", text.movements],
          ["accounts", text.accounts],
          ["review", text.review],
          ["import", text.import],
          ["banking", text.banking],
          ["planning", text.planning],
          ["netWorth", text.netWorth],
          ["investments", text.investments],
          ["analysis", text.analysis],
        ].map(([key, label]) => (
          <button
            aria-current={activeView === key ? "page" : undefined}
            className={activeView === key ? "is-active" : ""}
            key={key}
            onClick={() => setActiveView(key)}
            ref={activeView === key ? activeFinanceTabRef : undefined}
            type="button"
          >
            {label}
          </button>
        ))}
      </nav>

      {actionError && (
        <p className="life-finance__notice life-finance__notice--error" role="alert">
          {text.writeError} <code>{actionError}</code>
        </p>
      )}
      {loadError && data && (
        <p className="life-finance__notice life-finance__notice--error" role="alert">
          {text.loadError} <code>{loadError}</code>
        </p>
      )}
      {notice && (
        <p className="life-finance__notice" role="status">
          {notice}
        </p>
      )}

      {activeView === "overview" && (
        <>
          <section aria-label={text.balance} className="life-finance__balance-grid">
            {currencyTotals.length ? (
              currencyTotals.map((total) => (
                <article
                  className="life-finance-balance"
                  data-balance-status={total.status}
                  key={total.currency}
                >
                  <div className="life-finance-balance__top">
                    <span>{text.balance}</span>
                    <span>{total.currency}</span>
                  </div>
                  <strong>
                    {total.amountMinor === undefined
                      ? text.balanceUnavailable
                      : formatFinanceMoney(
                          total.amountMinor,
                          total.currency,
                          locale,
                        )}
                  </strong>
                  {total.status !== "available" && (
                    <small>
                      {total.status === "partial"
                        ? text.partialBalance
                        : text.openingBalanceNeeded}
                    </small>
                  )}
                  <small>
                    {text.balanceAsOf}{" "}
                    {selectedSummary?.asOf
                      ? formatFinanceDate(selectedSummary.asOf, locale)
                      : ""}
                  </small>
                </article>
              ))
            ) : (
              <article className="life-finance-balance">
                <span>{text.balance}</span>
                <strong>{text.balanceUnavailable}</strong>
                <small>{text.noAccounts}</small>
              </article>
            )}
          </section>

          <section aria-labelledby="life-finance-report-title">
            <header className="life-finance__section-heading">
              <div>
                <p className="life-eyebrow">{text.balanceAsOf} {selectedSummary?.asOf}</p>
                <h2 id="life-finance-report-title">{text.monthlyReport}</h2>
              </div>
            </header>
            {cashflow.length ? (
              <div className="life-finance__metrics">
                {cashflow.map((item) => (
                  <div className="life-finance__currency-metrics" key={item.currency}>
                    <MetricCard
                      label={`${text.income} · ${item.currency}`}
                      module="finance"
                      value={formatFinanceMoney(item.incomeMinor, item.currency, locale)}
                    />
                    <MetricCard
                      label={`${text.expenses} · ${item.currency}`}
                      module="finance"
                      value={formatFinanceMoney(-item.expenseMinor, item.currency, locale)}
                    />
                    <MetricCard
                      label={`${text.net} · ${item.currency}`}
                      module="finance"
                      trend={item.netMinor > 0 ? "positive" : item.netMinor < 0 ? "negative" : "neutral"}
                      value={formatFinanceMoney(item.netMinor, item.currency, locale)}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <p className="life-finance__empty">{text.noMovements}</p>
            )}
          </section>

          <div className="life-finance__overview-grid">
            <section aria-labelledby="life-finance-latest-title" className="life-finance-panel">
              <header className="life-finance__section-heading">
                <h2 id="life-finance-latest-title">{text.recentMovements}</h2>
                <Button onClick={() => setActiveView("movements")} variant="ghost">
                  {text.movements}
                </Button>
              </header>
              <MovementList
                accountsById={accountsById}
                categoriesById={categoriesById}
                locale={locale}
                onCorrect={openCorrect}
                onReverse={openReverse}
                owner={isOwner}
                text={text}
                transactions={selectedSummary?.latestTransactions ?? []}
              />
            </section>

            <section aria-labelledby="life-finance-categories-title" className="life-finance-panel">
              <header className="life-finance__section-heading">
                <h2 id="life-finance-categories-title">{text.spendingByCategory}</h2>
              </header>
              {cashflow.some((item) => item.categories.length) ? (
                <ul className="life-finance-category-list">
                  {cashflow.flatMap((item) =>
                    item.categories.map((category) => (
                      <li key={`${item.currency}-${category.categoryId}`}>
                        <span>
                          {category.name}
                          <small>{item.currency}</small>
                        </span>
                        <strong>
                          {formatFinanceMoney(
                            -category.amountMinor,
                            item.currency,
                            locale,
                          )}
                        </strong>
                      </li>
                    )),
                  )}
                </ul>
              ) : (
                <p className="life-finance__empty">{text.noCategories}</p>
              )}
            </section>
          </div>
        </>
      )}

      {activeView === "accounts" && (
        <section aria-labelledby="life-finance-accounts-title">
          <header className="life-finance__section-heading">
            <h2 id="life-finance-accounts-title">{text.accounts}</h2>
            {isOwner && (
              <Button onClick={() => setModal("account")}>{text.addAccount}</Button>
            )}
          </header>
          {accounts.length ? (
            <div className="life-finance-account-grid">
              {accounts.map((account) => {
                const balance = selectedSummary?.accounts.find(
                  (entry) => entry.accountId === account.id,
                )?.balance;
                return (
                  <article className="life-finance-account" key={account.id}>
                    <div className="life-finance-account__heading">
                      <div>
                        <h3>{account.name}</h3>
                        <p>{accountTypeLabel(account.type, text)}</p>
                      </div>
                      <span className="life-finance-account__currency">
                        {account.currency}
                      </span>
                    </div>
                    <strong>
                      {balance?.status === "available"
                        ? formatFinanceMoney(balance.amountMinor, account.currency, locale)
                        : text.balanceUnavailable}
                    </strong>
                    {balance?.status !== "available" && (
                      <small>{text.openingBalanceNeeded}</small>
                    )}
                    <div className="life-finance-account__footer">
                      <span>{account.status === "active" ? text.active : text.archived}</span>
                      {isOwner && (
                        <Button
                          onClick={() => archiveAccount(account)}
                          variant="ghost"
                        >
                          {account.status === "active" ? text.archive : text.restore}
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className="life-finance__empty">{text.noAccounts}</p>
          )}
        </section>
      )}

      {activeView === "movements" && (
        <section aria-labelledby="life-finance-movements-title">
          <header className="life-finance__section-heading">
            <div>
              <h2 id="life-finance-movements-title">{text.movements}</h2>
              <p>{text.noFakeData}</p>
            </div>
            {isOwner && (
              <div className="life-finance__header-actions">
                <Button
                  onClick={() => setModal("category")}
                  variant="secondary"
                >
                  {text.addCategory}
                </Button>
                <Button
                  onClick={() => setModal("transfer")}
                  variant="secondary"
                >
                  {text.addTransfer}
                </Button>
                <Button onClick={() => setModal("movement")}>
                  {text.addMovement}
                </Button>
              </div>
            )}
          </header>
          <MovementTable
            accountsById={accountsById}
            categoriesById={categoriesById}
            locale={locale}
            onCorrect={openCorrect}
            onReverse={openReverse}
            owner={isOwner}
            text={text}
            transactions={transactions}
          />
          {data?.nextCursor && (
            <Button
              className="life-finance__load-more"
              disabled={pendingAction === "load-more"}
              onClick={loadMore}
              variant="secondary"
            >
              {pendingAction === "load-more" ? text.loading : text.loadMore}
            </Button>
          )}
        </section>
      )}

      <FinanceImportPanel
        activeView={activeView}
        accounts={accounts}
        isOwner={isOwner}
        tenantId={selectedTenantId}
      />
      <BankReviewPanel
        accounts={accounts}
        active={activeView === "review"}
        isOwner={isOwner}
        tenantId={selectedTenantId}
      />
      {activeView === "banking" && (
        <BankingPage
          accounts={accounts}
          isOwner={isOwner}
          key={selectedTenantId}
          onDataChanged={reload}
          tenantId={selectedTenantId}
        />
      )}
      {activeView === "planning" && (
        <FinancePlanningPanel
          accounts={accounts}
          categories={categories}
          isOwner={isOwner}
          tenantId={selectedTenantId}
          transactions={transactions}
        />
      )}
      {activeView === "netWorth" && (
        <FinanceNetWorthPanel
          isOwner={isOwner}
          key={selectedTenantId}
          tenantId={selectedTenantId}
        />
      )}
      {activeView === "investments" && (
        <FinanceInvestmentsPanel
          accountBalances={selectedSummary?.accounts ?? []}
          accounts={accounts}
          isOwner={isOwner}
          key={selectedTenantId}
          onDataChanged={reload}
          tenantId={selectedTenantId}
        />
      )}
      {activeView === "analysis" && (
        <FinanceAnalyticsPanel
          key={selectedTenantId}
          tenantId={selectedTenantId}
        />
      )}

      <Modal
        actions={null}
        className="life-finance-modal"
        onClose={() => setModal("")}
        open={modal === "account"}
        title={text.addAccount}
      >
        <form className="life-finance-form" onSubmit={submitAccount}>
          <TextField label={text.accountName} maxLength={120} name="name" required />
          <label className="life-field">
            <span className="life-field__label">{text.accountType}</span>
            <select className="life-input" defaultValue="checking" name="type">
              <option value="checking">{text.checking}</option>
              <option value="savings">{text.savings}</option>
              <option value="payment_card">{text.paymentCard}</option>
              <option value="cash">{text.cash}</option>
            </select>
          </label>
          <TextField
            defaultValue="EUR"
            label={text.currency}
            maxLength={3}
            name="currency"
            required
          />
          <TextField
            inputMode="decimal"
            label={text.openingBalance}
            name="openingBalance"
            placeholder="0.00"
          />
          <TextField label={text.openingDate} name="openingDate" type="date" />
          <FormActions
            busy={pendingAction === "account"}
            onCancel={() => setModal("")}
            text={text}
          />
        </form>
      </Modal>

      <Modal
        actions={null}
        className="life-finance-modal"
        onClose={() => setModal("")}
        open={modal === "movement"}
        title={text.addMovement}
      >
        {activeAccounts.length ? (
          <form className="life-finance-form" onSubmit={submitMovement}>
            <label className="life-field">
              <span className="life-field__label">{text.account}</span>
              <select className="life-input" name="accountId" required>
                <option value="">{text.chooseAccount}</option>
                {activeAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name} · {account.currency}
                  </option>
                ))}
              </select>
            </label>
            <label className="life-field">
              <span className="life-field__label">{text.kind}</span>
                <select
                  className="life-input"
                  name="kind"
                  onChange={(event) => setMovementKind(event.target.value)}
                  value={movementKind}
                  required
                >
                  <option value="expense">{text.expenseKind}</option>
                  <option value="income">{text.incomeKind}</option>
              </select>
            </label>
            <TextField inputMode="decimal" label={text.amount} name="amount" required />
            <TextField label={text.description} maxLength={500} name="description" required />
            <TextField
              defaultValue={getFinanceDateKey()}
              label={text.date}
              name="bookingDate"
              required
              type="date"
            />
            <label className="life-field">
              <span className="life-field__label">{text.category}</span>
              <select className="life-input" name="categoryId">
                <option value="">{text.chooseCategory}</option>
                {activeCategories
                  .filter((category) => category.kind === movementKind)
                  .map((category) => (
                  <option key={category.id} value={category.id}>
                    {categoryLabel(category, locale)}
                  </option>
                  ))}
              </select>
            </label>
            <TextField
              label={text.counterparty}
              maxLength={160}
              name="counterparty"
            />
            <FormActions
              busy={pendingAction === "movement"}
              onCancel={() => setModal("")}
              text={text}
            />
          </form>
        ) : (
          <p>{text.noAccountsForMovement}</p>
        )}
      </Modal>

      <Modal
        actions={null}
        className="life-finance-modal"
        onClose={() => setModal("")}
        open={modal === "transfer"}
        title={text.addTransfer}
      >
        {activeAccounts.length > 1 ? (
          <form className="life-finance-form" onSubmit={submitTransfer}>
            <AccountSelect
              accounts={activeAccounts}
              label={text.transferFrom}
              name="sourceAccountId"
              text={text}
            />
            <AccountSelect
              accounts={activeAccounts}
              label={text.transferTo}
              name="destinationAccountId"
              text={text}
            />
            <TextField inputMode="decimal" label={text.sourceAmount} name="sourceAmount" required />
            <TextField
              inputMode="decimal"
              label={text.destinationAmount}
              name="destinationAmount"
              required
            />
            <TextField
              defaultValue={getFinanceDateKey()}
              label={text.date}
              name="bookingDate"
              required
              type="date"
            />
            <TextField inputMode="decimal" label={text.feeAmount} name="feeAmount" />
            <label className="life-field">
              <span className="life-field__label">{text.feeTreatment}</span>
              <select className="life-input" defaultValue="separate" name="feeTreatment">
                <option value="separate">{text.feeSeparate}</option>
                <option value="included">{text.feeIncluded}</option>
              </select>
            </label>
            <p className="life-finance__muted">{text.transferNotice}</p>
            <FormActions
              busy={pendingAction === "transfer"}
              onCancel={() => setModal("")}
              text={text}
            />
          </form>
        ) : (
          <p>{text.noAccountsForMovement}</p>
        )}
      </Modal>

      <Modal
        actions={null}
        className="life-finance-modal"
        onClose={() => setModal("")}
        open={modal === "category"}
        title={text.addCategory}
      >
        <form className="life-finance-form" onSubmit={submitCategory}>
          <TextField label={text.customCategoryName} maxLength={60} name="name" required />
          <label className="life-field">
            <span className="life-field__label">{text.kind}</span>
            <select className="life-input" name="kind">
              <option value="expense">{text.expenseKind}</option>
              <option value="income">{text.incomeKind}</option>
            </select>
          </label>
          <FormActions
            busy={pendingAction === "category"}
            onCancel={() => setModal("")}
            text={text}
          />
        </form>
      </Modal>

      <Modal
        actions={null}
        className="life-finance-modal"
        onClose={() => setModal("")}
        open={modal === "reverse"}
        title={text.reverseTitle}
      >
        {selectedTransaction && (
          <form className="life-finance-form" onSubmit={submitReverse}>
            <p>{text.reverseConfirm}</p>
            <TextField
              defaultValue={getFinanceDateKey()}
              label={text.date}
              name="bookingDate"
              required
              type="date"
            />
            <FormActions
              busy={pendingAction === "reverse-transaction"}
              onCancel={() => setModal("")}
              text={text}
            />
          </form>
        )}
      </Modal>

      <Modal
        actions={null}
        className="life-finance-modal"
        onClose={() => setModal("")}
        open={modal === "correct"}
        title={text.correctTitle}
      >
        {selectedTransaction && (
          <form className="life-finance-form" onSubmit={submitCorrection}>
            <TextField
              defaultValue={financeMinorToDecimalInput(
                Math.abs(selectedTransaction.amountMinor),
                selectedTransaction.currency,
              )}
              inputMode="decimal"
              label={text.amount}
              name="amount"
              required
            />
            <label className="life-field">
              <span className="life-field__label">{text.kind}</span>
              <select
                className="life-input"
                onChange={(event) => setCorrectionKind(event.target.value)}
                value={correctionKind}
                name="kind"
              >
                <option value="expense">{text.expenseKind}</option>
                <option value="income">{text.incomeKind}</option>
              </select>
            </label>
            <TextField
              defaultValue={selectedTransaction.description}
              label={text.description}
              maxLength={500}
              name="description"
              required
            />
            <TextField
              defaultValue={selectedTransaction.bookingDate}
              label={text.date}
              name="bookingDate"
              required
              type="date"
            />
            <label className="life-field">
              <span className="life-field__label">{text.category}</span>
              <select
                className="life-input"
                defaultValue={selectedTransaction.categoryId || ""}
                name="categoryId"
              >
                <option value="">{text.chooseCategory}</option>
                {activeCategories
                  .filter((category) => category.kind === correctionKind)
                  .map((category) => (
                  <option key={category.id} value={category.id}>
                    {categoryLabel(category, locale)}
                  </option>
                  ))}
              </select>
            </label>
            <FormActions
              busy={pendingAction === "correct-transaction"}
              onCancel={() => setModal("")}
              text={text}
            />
          </form>
        )}
      </Modal>
    </ModuleTheme>
  );
};

const FormActions = ({ busy, onCancel, text }) => (
  <div className="life-finance-form__actions">
    <Button onClick={onCancel} variant="secondary">
      {text.cancel}
    </Button>
    <Button disabled={busy} type="submit">
      {busy ? text.loading : text.save}
    </Button>
  </div>
);

const AccountSelect = ({ accounts, label, name, text }) => (
  <label className="life-field">
    <span className="life-field__label">{label}</span>
    <select className="life-input" name={name} required>
      <option value="">{text.chooseAccount}</option>
      {accounts.map((account) => (
        <option key={account.id} value={account.id}>
          {account.name} · {account.currency}
        </option>
      ))}
    </select>
  </label>
);

const MovementList = ({
  accountsById,
  categoriesById,
  locale,
  onCorrect,
  onReverse,
  owner,
  text,
  transactions,
}) => {
  if (!transactions.length) {
    return <p className="life-finance__empty">{text.noMovements}</p>;
  }
  return (
    <ul className="life-finance-movement-list">
      {transactions.map((transaction) => (
        <li key={transaction.id}>
          <div>
            <strong>{transaction.description}</strong>
            <small>
              {transaction.categoryName ||
                categoriesById.get(transaction.categoryId)?.name ||
                transaction.accountName ||
                accountsById.get(transaction.accountId)?.name}
              {" · "}
              {formatFinanceDate(transaction.bookingDate, locale)}
            </small>
          </div>
          <strong
            className={
              transaction.amountMinor < 0
                ? "life-finance-amount--negative"
                : "life-finance-amount--positive"
            }
          >
            {formatFinanceMoney(
              transaction.amountMinor,
              transaction.currency,
              locale,
            )}
          </strong>
          {owner &&
            transaction.origin === "manual" &&
            transaction.status === "booked" &&
            !transaction.transferId &&
            !transaction.reversalOfTransactionId && (
              <div className="life-finance-movement-list__actions">
                <button onClick={() => onCorrect(transaction)} type="button">
                  {text.correct}
                </button>
                <button onClick={() => onReverse(transaction)} type="button">
                  {text.reverse}
                </button>
              </div>
            )}
        </li>
      ))}
    </ul>
  );
};

const MovementTable = ({
  accountsById,
  categoriesById,
  locale,
  onCorrect,
  onReverse,
  owner,
  text,
  transactions,
}) => {
  const columns = [
    { key: "bookingDate", header: text.date },
    { key: "description", header: text.description },
    { key: "account", header: text.account },
    { key: "type", header: text.kind },
    { key: "category", header: text.category },
    { key: "amount", header: text.amount },
    { key: "status", header: text.status },
    { key: "actions", header: text.action },
  ];
  const rows = transactions.map((transaction) => ({
    id: transaction.id,
    bookingDate: formatFinanceDate(transaction.bookingDate, locale),
    description: transaction.description,
    account:
      accountsById.get(transaction.accountId)?.name ||
      transaction.accountName ||
      text.unavailable,
    type: transactionTypeLabel(transaction, text),
    category:
      transaction.categoryName ||
      categoriesById.get(transaction.categoryId)?.name ||
      "—",
    status: text[transaction.status] || transaction.status,
    amount: (
      <span
        className={
          transaction.amountMinor < 0
            ? "life-finance-amount--negative"
            : "life-finance-amount--positive"
        }
      >
        {formatFinanceMoney(transaction.amountMinor, transaction.currency, locale)}
      </span>
    ),
    actions:
      owner &&
      transaction.origin === "manual" &&
      transaction.status === "booked" &&
      !transaction.transferId &&
      !transaction.reversalOfTransactionId ? (
        <span className="life-finance-table-actions">
          <button
            aria-label={`${text.correct}: ${transaction.description}`}
            onClick={() => onCorrect(transaction)}
            type="button"
          >
            {text.correct}
          </button>
          <button
            aria-label={`${text.reverse}: ${transaction.description}`}
            onClick={() => onReverse(transaction)}
            type="button"
          >
            {text.reverse}
          </button>
        </span>
      ) : (
        "—"
      ),
  }));
  return (
    <DataTable
      caption={text.movements}
      columns={columns}
      emptyMessage={text.noMovements}
      rows={rows}
    />
  );
};

export { FinancePage };
export default FinancePage;
