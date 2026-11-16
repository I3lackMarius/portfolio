import { useEffect, useMemo, useState } from "react";
import i18next from "i18next";
import PropTypes from "prop-types";
import { Button, TextField } from "../components/index.js";
import { financeApi } from "./financeApi.js";
import {
  financeMinorToDecimalInput,
  formatFinanceMoney,
  getFinanceDateKey,
} from "./financeFormatting.js";

const copy = {
  en: {
    title: "Investments",
    subtitle: "Track portfolio cash, positions, trades and manual valuations.",
    portfolio: "Portfolio",
    newPortfolio: "New portfolio",
    name: "Portfolio name",
    currency: "Currency",
    brokerCashAccount: "Dedicated broker cash account",
    noBrokerCashAccount: "Use a manual account with zero opening and current balance. Existing movements can be linked.",
    linkLedgerMovement: "Link an existing ledger movement (optional)",
    createNewMovement: "Create a new ledger movement",
    movementMustMatch: "The selected movement must match the operation date and cash change.",
    savePortfolio: "Create portfolio",
    operation: "Record operation",
    kind: "Operation type",
    contribution: "Contribution",
    withdrawal: "Withdrawal",
    dividend: "Dividend",
    fee: "Fee",
    buy: "Buy",
    sell: "Sell",
    opening_position: "Opening position",
    costBasis: "Total opening cost basis",
    averageCost: "Average cost",
    realizedProfitLoss: "Realized profit / loss",
    contributionPlan: "Monthly contribution plan",
    monthlyAmount: "Monthly amount",
    planStartDate: "Plan start date",
    planEndDate: "Plan end date (optional)",
    planStatus: "Plan status",
    paused: "Paused",
    planned: "Planned",
    actual: "Actual",
    savePlan: "Save plan",
    transferForCash: "Use a ledger transfer to add or withdraw portfolio cash.",
    correct: "Correct",
    correctOperation: "Correct investment operation",
    saveCorrection: "Save correction",
    cancelCorrection: "Cancel correction",
    corrected: "Correction",
    date: "Date",
    amount: "Amount",
    symbol: "Ticker / symbol",
    instrumentName: "Instrument name",
    quantity: "Quantity",
    unitPrice: "Unit price",
    fees: "Fees (optional)",
    note: "Note (optional)",
    record: "Record",
    valuation: "Record valuation",
    securitiesValue: "Securities value",
    addValuation: "Add valuation",
    cash: "Available cash",
    positions: "Positions",
    value: "Portfolio value",
    unvalued: "Securities not valued",
    stale: "Securities valuation needs updating",
    noPortfolios: "No investment portfolios recorded.",
    noOperations: "No operations recorded for this portfolio.",
    noPositions: "No open positions.",
    valuationHistory: "Valuation history",
    archived: "Archived",
    archive: "Archive portfolio",
    restore: "Restore portfolio",
    loading: "Loading investment data…",
    loadError: "Investment data could not be loaded.",
    actionError: "The change could not be saved.",
    operationDate: "Date",
    type: "Type",
    details: "Details",
    cashChange: "Cash change",
    state: "Status",
    active: "Active",
  },
  it: {
    title: "Investimenti",
    subtitle: "Gestisci liquidità, posizioni, operazioni e valutazioni manuali.",
    portfolio: "Portafoglio",
    newPortfolio: "Nuovo portafoglio",
    name: "Nome portafoglio",
    currency: "Valuta",
    brokerCashAccount: "Conto liquidità dedicato al broker",
    noBrokerCashAccount: "Usa un conto manuale con saldo iniziale e attuale pari a zero. Puoi collegare movimenti esistenti.",
    linkLedgerMovement: "Collega un movimento ledger esistente (facoltativo)",
    createNewMovement: "Crea un nuovo movimento ledger",
    movementMustMatch: "Il movimento selezionato deve coincidere con data e variazione di liquidità dell'operazione.",
    savePortfolio: "Crea portafoglio",
    operation: "Registra operazione",
    kind: "Tipo di operazione",
    contribution: "Versamento",
    withdrawal: "Prelievo",
    dividend: "Dividendo",
    fee: "Commissione",
    buy: "Acquisto",
    sell: "Vendita",
    opening_position: "Posizione iniziale",
    costBasis: "Costo totale iniziale",
    averageCost: "Costo medio",
    realizedProfitLoss: "Profitto / perdita realizzati",
    contributionPlan: "Piano di contribuzione mensile",
    monthlyAmount: "Importo mensile",
    planStartDate: "Data iniziale del piano",
    planEndDate: "Data finale del piano (facoltativa)",
    planStatus: "Stato del piano",
    paused: "In pausa",
    planned: "Previsto",
    actual: "Effettivo",
    savePlan: "Salva piano",
    transferForCash: "Usa un trasferimento ledger per versare o prelevare liquidità dal portafoglio.",
    correct: "Correggi",
    correctOperation: "Correggi operazione di investimento",
    saveCorrection: "Salva correzione",
    cancelCorrection: "Annulla correzione",
    corrected: "Correzione",
    date: "Data",
    amount: "Importo",
    symbol: "Ticker / simbolo",
    instrumentName: "Nome strumento",
    quantity: "Quantità",
    unitPrice: "Prezzo unitario",
    fees: "Commissioni (facoltative)",
    note: "Nota (facoltativa)",
    record: "Registra",
    valuation: "Registra valutazione",
    securitiesValue: "Valore titoli",
    addValuation: "Aggiungi valutazione",
    cash: "Liquidità disponibile",
    positions: "Posizioni",
    value: "Valore portafoglio",
    unvalued: "Titoli non valutati",
    stale: "Valutazione dei titoli da aggiornare",
    noPortfolios: "Nessun portafoglio investimenti registrato.",
    noOperations: "Nessuna operazione registrata per questo portafoglio.",
    noPositions: "Nessuna posizione aperta.",
    valuationHistory: "Storico valutazioni",
    archived: "Archiviato",
    archive: "Archivia portafoglio",
    restore: "Ripristina portafoglio",
    loading: "Caricamento investimenti…",
    loadError: "Impossibile caricare gli investimenti.",
    actionError: "Impossibile salvare la modifica.",
    operationDate: "Data",
    type: "Tipo",
    details: "Dettagli",
    cashChange: "Variazione liquidità",
    state: "Stato",
    active: "Attivo",
  },
};

const getCopy = () => copy[i18next.language?.startsWith("it") ? "it" : "en"];
const operationKinds = ["dividend", "fee", "buy", "sell", "opening_position"];

const createIdempotencyKey = () => {
  if (!globalThis.crypto?.randomUUID) {
    throw new Error("Secure idempotency keys are not available in this browser.");
  }
  return globalThis.crypto.randomUUID();
};

const FinanceInvestmentsPanel = ({
  accountBalances = [],
  accounts,
  onDataChanged,
  tenantId,
  isOwner,
}) => {
  const text = getCopy();
  const locale = i18next.language?.startsWith("it") ? "it-IT" : "en-GB";
  const [asOf] = useState(getFinanceDateKey());
  const [data, setData] = useState(null);
  const [operations, setOperations] = useState([]);
  const [unlinkedMovements, setUnlinkedMovements] = useState([]);
  const [contributionPlan, setContributionPlan] = useState(null);
  const [selectedId, setSelectedId] = useState("");
  const [portfolioCurrency, setPortfolioCurrency] = useState("EUR");
  const [cashAccountId, setCashAccountId] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [kind, setKind] = useState("buy");
  const [correctingOperation, setCorrectingOperation] = useState(null);
  const [correctionKind, setCorrectionKind] = useState("buy");
  const [linkedMovementId, setLinkedMovementId] = useState("");

  const portfolios = useMemo(() => data?.portfolios ?? [], [data]);
  const selected = useMemo(
    () => portfolios.find((portfolio) => portfolio.id === selectedId) ?? null,
    [portfolios, selectedId],
  );
  const mappedCashAccountIds = useMemo(
    () => new Set(portfolios.map((portfolio) => portfolio.cashAccountId).filter(Boolean)),
    [portfolios],
  );
  const balancesByAccountId = useMemo(
    () => new Map(accountBalances.map((account) => [account.accountId, account.balance])),
    [accountBalances],
  );
  const eligibleCashAccounts = useMemo(
    () =>
      accounts.filter(
        (account) =>
          account.status === "active" &&
          account.origin === "manual" &&
          account.currency === portfolioCurrency &&
          account.openingBalanceMinor === 0 &&
          account.openingDate &&
          balancesByAccountId.get(account.id)?.status === "available" &&
          balancesByAccountId.get(account.id)?.amountMinor === 0 &&
          !mappedCashAccountIds.has(account.id),
      ),
    [accounts, balancesByAccountId, mappedCashAccountIds, portfolioCurrency],
  );

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setLoadError("");
    setOperations([]);
    setUnlinkedMovements([]);
    setContributionPlan(null);
    financeApi
      .loadInvestments(tenantId, { asOf, signal: controller.signal })
      .then(async (result) => {
        const chosenId =
          result.portfolios.find((item) => item.id === selectedId)?.id ??
          result.portfolios.find((item) => item.status === "active")?.id ??
          result.portfolios[0]?.id ??
          "";
        const [operationResult, movementResult, planResult] = chosenId
          ? await Promise.all([
              financeApi.listInvestmentOperations(tenantId, chosenId, {
                signal: controller.signal,
              }),
              financeApi.listInvestmentUnlinkedMovements(
                tenantId,
                chosenId,
                { signal: controller.signal },
              ),
              financeApi.getInvestmentContributionPlan(tenantId, chosenId, {
                asOf,
                signal: controller.signal,
              }),
            ])
          : [{ operations: [] }, { transactions: [] }, { plan: null, periods: [] }];
        if (active) {
          setData(result);
          setSelectedId(chosenId);
          setOperations(operationResult.operations);
          setUnlinkedMovements(movementResult.transactions);
          setContributionPlan(planResult);
        }
      })
      .catch((error) => {
        if (active && error.name !== "CanceledError") {
          setLoadError(error?.response?.data?.code || error.message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [tenantId, asOf, reloadKey, selectedId]);

  const runAction = async (name, action) => {
    setBusy(name);
    setActionError("");
    try {
      const result = await action();
      if (result?.id && name === "portfolio") setSelectedId(result.id);
      if (result && name === "operation") setLinkedMovementId("");
      setReloadKey((value) => value + 1);
      onDataChanged?.();
      return result;
    } catch (error) {
      setActionError(error?.response?.data?.code || error.message);
      return null;
    } finally {
      setBusy("");
    }
  };

  const submitPortfolio = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      name: String(form.get("name") || ""),
      currency: portfolioCurrency,
      cashAccountId,
    };
    void runAction("portfolio", () =>
      financeApi.createInvestmentPortfolio(
        tenantId,
        payload,
        createIdempotencyKey(),
      ),
    );
    event.currentTarget.reset();
  };

  const submitOperation = (event) => {
    event.preventDefault();
    if (!selected) return;
    const form = new FormData(event.currentTarget);
    const payload = {
      kind,
      operationDate: String(form.get("operationDate") || ""),
    };
    const note = String(form.get("note") || "").trim();
    if (note) payload.note = note;
    if (linkedMovementId && kind !== "opening_position") {
      payload.ledgerTransactionId = linkedMovementId;
    }
    if (kind === "buy" || kind === "sell" || kind === "opening_position") {
      payload.symbol = String(form.get("symbol") || "");
      payload.instrumentName = String(form.get("instrumentName") || "");
      payload.quantity = String(form.get("quantity") || "");
      if (kind === "opening_position") {
        payload.costBasis = String(form.get("costBasis") || "");
      } else {
        payload.unitPrice = String(form.get("unitPrice") || "");
        const fees = String(form.get("fees") || "").trim();
        if (fees) payload.fees = fees;
      }
    } else {
      payload.amount = String(form.get("amount") || "");
    }
    void runAction("operation", () =>
      financeApi.createInvestmentOperation(
        tenantId,
        selected.id,
        payload,
        createIdempotencyKey(),
      ),
    );
    event.currentTarget.reset();
  };

  const submitCorrection = (event) => {
    event.preventDefault();
    if (!selected || !correctingOperation) return;
    const form = new FormData(event.currentTarget);
    const payload = {
      kind: correctionKind,
      operationDate: String(form.get("operationDate") || ""),
    };
    const note = String(form.get("note") || "").trim();
    if (note) payload.note = note;
    if (["buy", "sell", "opening_position"].includes(correctionKind)) {
      payload.symbol = String(form.get("symbol") || "");
      payload.instrumentName = String(form.get("instrumentName") || "");
      payload.quantity = String(form.get("quantity") || "");
      if (correctionKind === "opening_position") {
        payload.costBasis = String(form.get("costBasis") || "");
      } else {
        payload.unitPrice = String(form.get("unitPrice") || "");
        const fees = String(form.get("fees") || "").trim();
        if (fees) payload.fees = fees;
      }
    } else {
      payload.amount = String(form.get("amount") || "");
    }
    void runAction("correction", () =>
      financeApi.correctInvestmentOperation(
        tenantId,
        selected.id,
        correctingOperation.id,
        payload,
        createIdempotencyKey(),
      ),
    ).then((result) => {
      if (result) setCorrectingOperation(null);
    });
  };

  const submitContributionPlan = (event) => {
    event.preventDefault();
    if (!selected) return;
    const form = new FormData(event.currentTarget);
    const endDate = String(form.get("endDate") || "").trim();
    const payload = {
      monthlyAmount: String(form.get("monthlyAmount") || ""),
      startDate: String(form.get("startDate") || ""),
      status: String(form.get("status") || "active"),
      revision: contributionPlan?.plan?.revision ?? 0,
      ...(endDate ? { endDate } : {}),
    };
    void runAction("plan", () =>
      financeApi.saveInvestmentContributionPlan(
        tenantId,
        selected.id,
        payload,
      ),
    );
  };

  const submitValuation = (event) => {
    event.preventDefault();
    if (!selected) return;
    const form = new FormData(event.currentTarget);
    const payload = {
      value: String(form.get("value") || ""),
      valuationDate: String(form.get("valuationDate") || ""),
    };
    const note = String(form.get("note") || "").trim();
    if (note) payload.note = note;
    void runAction("valuation", () =>
      financeApi.addInvestmentValuation(
        tenantId,
        selected.id,
        payload,
        createIdempotencyKey(),
      ),
    );
    event.currentTarget.reset();
  };

  const toggleArchive = () => {
    if (!selected) return;
    const status = selected.status === "active" ? "archived" : "active";
    void runAction("status", () =>
      financeApi.updateInvestmentPortfolio(tenantId, selected.id, { status }),
    );
  };

  if (loading && !data) return <p role="status">{text.loading}</p>;
  if (loadError && !data) {
    return (
      <section className="life-finance-panel" role="alert">
        <p>{text.loadError}</p>
        <code>{loadError}</code>
      </section>
    );
  }

  return (
    <section className="life-finance life-investments" aria-labelledby="life-investments-title">
      <header className="life-finance__header">
        <div>
          <h2 id="life-investments-title">{text.title}</h2>
          <p className="life-page-heading__description">{text.subtitle}</p>
        </div>
        {selected && (
          <label className="life-field">
            <span className="life-field__label">{text.portfolio}</span>
            <select
              className="life-input"
              onChange={(event) => {
                setSelectedId(event.target.value);
                setLinkedMovementId("");
                setCorrectingOperation(null);
              }}
              value={selected.id}
            >
              {portfolios.map((portfolio) => (
                <option key={portfolio.id} value={portfolio.id}>
                  {portfolio.name} · {portfolio.currency}
                  {portfolio.status === "archived" ? ` · ${text.archived}` : ""}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>

      {actionError && (
        <p className="life-finance__notice life-finance__notice--error" role="alert">
          {text.actionError} <code>{actionError}</code>
        </p>
      )}
      {loadError && data && (
        <p className="life-finance__notice life-finance__notice--error" role="alert">
          {text.loadError} <code>{loadError}</code>
        </p>
      )}

      {!portfolios.length && <p className="life-finance__empty">{text.noPortfolios}</p>}

      {selected && (
        <>
          <section className="life-finance__balance-grid" aria-label={text.value}>
            <article className="life-finance-balance">
              <span>{text.cash} · {selected.currency}</span>
              <strong>{formatFinanceMoney(selected.cashBalanceMinor, selected.currency, locale)}</strong>
            </article>
            <article className="life-finance-balance">
              <span>{text.value} · {selected.currency}</span>
              <strong>
                {selected.totalValueMinor === undefined
                  ? selected.valueStatus === "stale"
                    ? text.stale
                    : text.unvalued
                  : formatFinanceMoney(selected.totalValueMinor, selected.currency, locale)}
              </strong>
              <small>{selected.status === "archived" ? text.archived : text.active}</small>
            </article>
            <article className="life-finance-balance">
              <span>{text.realizedProfitLoss} · {selected.currency}</span>
              <strong>
                {formatFinanceMoney(
                  selected.realizedProfitLossMinor,
                  selected.currency,
                  locale,
                )}
              </strong>
            </article>
          </section>

          <section className="life-finance-panel" aria-labelledby="life-investments-positions-title">
            <header className="life-finance__section-heading">
              <h3 id="life-investments-positions-title">{text.positions}</h3>
            </header>
            {selected.positions.length ? (
              <ul className="life-finance-category-list">
                {selected.positions.map((position) => (
                  <li key={position.symbol}>
                    <span>
                      {position.instrumentName}
                      <small>{position.symbol} · {text.averageCost}:{" "}
                        {formatFinanceMoney(
                          position.averageCostMinorPerUnit,
                          selected.currency,
                          locale,
                        )}
                      </small>
                    </span>
                    <strong>
                      {formatQuantity(position.quantityAtoms)}
                      <small>
                        {formatFinanceMoney(
                          position.costBasisMinor,
                          selected.currency,
                          locale,
                        )}
                      </small>
                    </strong>
                  </li>
                ))}
              </ul>
            ) : <p className="life-finance__empty">{text.noPositions}</p>}
          </section>

          {selected.valuations.length > 0 && (
            <section className="life-finance-panel">
              <header className="life-finance__section-heading">
                <h3>{text.valuationHistory}</h3>
              </header>
              <ul className="life-net-worth-history">
                {selected.valuations.map((valuation) => (
                  <li key={valuation.id}>
                    <span>{valuation.valuationDate}</span>
                    <strong>
                      {formatFinanceMoney(
                        valuation.securitiesValueMinor,
                        selected.currency,
                        locale,
                      )}
                    </strong>
                    {valuation.note && <small>{valuation.note}</small>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {isOwner && selected.status === "active" && (
            <div className="life-investments__forms">
              <section className="life-finance-panel">
                <h3>{text.contributionPlan}</h3>
                {contributionPlan?.plan && (
                  <div className="life-table-scroll">
                    <table className="life-table">
                      <thead>
                        <tr>
                          <th>{text.date}</th>
                          <th>{text.planned}</th>
                          <th>{text.actual}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {contributionPlan.periods.map((period) => (
                          <tr key={period.month}>
                            <td>{period.month}</td>
                            <td>
                              {formatFinanceMoney(
                                period.plannedMinor,
                                selected.currency,
                                locale,
                              )}
                            </td>
                            <td>
                              {formatFinanceMoney(
                                period.actualMinor,
                                selected.currency,
                                locale,
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <form
                  className="life-finance-form"
                  key={contributionPlan?.plan?.revision ?? "new-plan"}
                  onSubmit={submitContributionPlan}
                >
                  <TextField
                    defaultValue={
                      contributionPlan?.plan
                        ? financeMinorToDecimalInput(
                            contributionPlan.plan.monthlyAmountMinor,
                            selected.currency,
                          )
                        : ""
                    }
                    label={text.monthlyAmount}
                    min="0"
                    name="monthlyAmount"
                    required
                    step="any"
                    type="number"
                  />
                  <TextField
                    defaultValue={contributionPlan?.plan?.startDate ?? getFinanceDateKey()}
                    label={text.planStartDate}
                    name="startDate"
                    required
                    type="date"
                  />
                  <TextField
                    defaultValue={contributionPlan?.plan?.endDate ?? ""}
                    label={text.planEndDate}
                    name="endDate"
                    type="date"
                  />
                  <label className="life-field">
                    <span className="life-field__label">{text.planStatus}</span>
                    <select
                      className="life-input"
                      defaultValue={contributionPlan?.plan?.status ?? "active"}
                      name="status"
                    >
                      <option value="active">{text.active}</option>
                      <option value="paused">{text.paused}</option>
                    </select>
                  </label>
                  <Button disabled={busy === "plan"} type="submit">
                    {text.savePlan}
                  </Button>
                </form>
              </section>
              <section className="life-finance-panel">
                <h3>{text.operation}</h3>
                <p className="life-finance__empty">{text.transferForCash}</p>
                <form className="life-finance-form" onSubmit={submitOperation}>
                  <label className="life-field">
                    <span className="life-field__label">{text.kind}</span>
                    <select
                      className="life-input"
                      onChange={(event) => {
                        setKind(event.target.value);
                        setLinkedMovementId("");
                      }}
                      value={kind}
                    >
                      {operationKinds.map((value) => <option key={value} value={value}>{text[value]}</option>)}
                    </select>
                  </label>
                  {kind !== "opening_position" && (
                    <label className="life-field">
                      <span className="life-field__label">{text.linkLedgerMovement}</span>
                      <select
                        className="life-input"
                        onChange={(event) => setLinkedMovementId(event.target.value)}
                        value={linkedMovementId}
                      >
                        <option value="">{text.createNewMovement}</option>
                        {unlinkedMovements.map((movement) => (
                          <option key={movement.id} value={movement.id}>
                            {movement.bookingDate} · {movement.description} ·{" "}
                            {formatFinanceMoney(
                              movement.amountMinor,
                              movement.currency,
                              locale,
                            )}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {kind !== "opening_position" && (
                    <small>{text.movementMustMatch}</small>
                  )}
                  <TextField defaultValue={getFinanceDateKey()} label={text.date} name="operationDate" required type="date" />
                  {kind === "buy" || kind === "sell" || kind === "opening_position" ? (
                    <>
                      <TextField label={text.symbol} maxLength={20} name="symbol" required />
                      <TextField label={text.instrumentName} maxLength={100} name="instrumentName" required />
                      <TextField label={text.quantity} min="0" name="quantity" required step="any" type="number" />
                      {kind === "opening_position" ? (
                        <TextField label={text.costBasis} min="0" name="costBasis" required step="any" type="number" />
                      ) : (
                        <>
                          <TextField label={text.unitPrice} min="0" name="unitPrice" required step="any" type="number" />
                          <TextField label={text.fees} min="0" name="fees" step="any" type="number" />
                        </>
                      )}
                    </>
                  ) : (
                    <TextField label={text.amount} min="0" name="amount" required step="any" type="number" />
                  )}
                  <TextField label={text.note} maxLength={200} name="note" />
                  <Button disabled={busy === "operation"} type="submit">{text.record}</Button>
                </form>
              </section>
              <section className="life-finance-panel">
                <h3>{text.valuation}</h3>
                <form className="life-finance-form" onSubmit={submitValuation}>
                  <TextField label={text.securitiesValue} min="0" name="value" required step="any" type="number" />
                  <TextField defaultValue={getFinanceDateKey()} label={text.date} name="valuationDate" required type="date" />
                  <TextField label={text.note} maxLength={200} name="note" />
                  <Button disabled={busy === "valuation"} type="submit">{text.addValuation}</Button>
                </form>
              </section>
            </div>
          )}

          {correctingOperation && isOwner && selected.status === "active" && (
            <section className="life-finance-panel">
              <h3>{text.correctOperation}</h3>
              <form className="life-finance-form" onSubmit={submitCorrection}>
                <label className="life-field">
                  <span className="life-field__label">{text.kind}</span>
                  <select
                    className="life-input"
                    onChange={(event) => setCorrectionKind(event.target.value)}
                    value={correctionKind}
                  >
                    {operationKinds.map((value) => (
                      <option key={value} value={value}>{text[value]}</option>
                    ))}
                  </select>
                </label>
                <TextField
                  defaultValue={correctingOperation.operationDate}
                  label={text.date}
                  name="operationDate"
                  required
                  type="date"
                />
                {["buy", "sell", "opening_position"].includes(correctionKind) ? (
                  <>
                    <TextField
                      defaultValue={correctingOperation.symbol}
                      label={text.symbol}
                      maxLength={20}
                      name="symbol"
                      required
                    />
                    <TextField
                      defaultValue={correctingOperation.instrumentName}
                      label={text.instrumentName}
                      maxLength={100}
                      name="instrumentName"
                      required
                    />
                    <TextField
                      defaultValue={correctingOperation.quantity}
                      label={text.quantity}
                      min="0"
                      name="quantity"
                      required
                      step="any"
                      type="number"
                    />
                    {correctionKind === "opening_position" ? (
                      <TextField
                        defaultValue={financeMinorToDecimalInput(
                          correctingOperation.costBasisMinor,
                          selected.currency,
                        )}
                        label={text.costBasis}
                        min="0"
                        name="costBasis"
                        required
                        step="any"
                        type="number"
                      />
                    ) : (
                      <>
                        <TextField
                          defaultValue={
                            correctingOperation.unitPriceMinor === undefined
                              ? ""
                              : financeMinorToDecimalInput(
                                  correctingOperation.unitPriceMinor,
                                  selected.currency,
                                )
                          }
                          label={text.unitPrice}
                          min="0"
                          name="unitPrice"
                          required
                          step="any"
                          type="number"
                        />
                        <TextField
                          defaultValue={
                            correctingOperation.feesMinor === undefined
                              ? ""
                              : financeMinorToDecimalInput(
                                  correctingOperation.feesMinor,
                                  selected.currency,
                                )
                          }
                          label={text.fees}
                          min="0"
                          name="fees"
                          step="any"
                          type="number"
                        />
                      </>
                    )}
                  </>
                ) : (
                  <TextField
                    defaultValue={financeMinorToDecimalInput(
                      correctingOperation.amountMinor,
                      selected.currency,
                    )}
                    label={text.amount}
                    min="0"
                    name="amount"
                    required
                    step="any"
                    type="number"
                  />
                )}
                <TextField
                  defaultValue={correctingOperation.note}
                  label={text.note}
                  maxLength={200}
                  name="note"
                />
                <Button disabled={busy === "correction"} type="submit">
                  {text.saveCorrection}
                </Button>
                <Button
                  onClick={() => setCorrectingOperation(null)}
                  type="button"
                  variant="ghost"
                >
                  {text.cancelCorrection}
                </Button>
              </form>
            </section>
          )}

          <section className="life-finance-panel" aria-labelledby="life-investments-operations-title">
            <header className="life-finance__section-heading">
              <h3 id="life-investments-operations-title">{text.operation}</h3>
              {isOwner && (
                <Button onClick={toggleArchive} variant="ghost" disabled={busy === "status"}>
                  {selected.status === "active" ? text.archive : text.restore}
                </Button>
              )}
            </header>
            {operations.length ? (
              <div className="life-table-scroll">
                <table className="life-table">
                  <thead><tr><th>{text.operationDate}</th><th>{text.type}</th><th>{text.details}</th><th>{text.cashChange}</th><th>{text.state}</th></tr></thead>
                  <tbody>
                    {operations.map((operation) => (
                      <tr key={operation.id}>
                        <td>{operation.operationDate}</td>
                        <td>{text[operation.kind] ?? operation.kind}</td>
                        <td>
                          {operation.symbol ? `${operation.symbol} · ${operation.quantity}` : operation.note || "—"}
                          {operation.correctsOperationId && <small>{text.corrected}</small>}
                        </td>
                        <td>{formatFinanceMoney(operation.cashDeltaMinor, selected.currency, locale)}</td>
                        <td>
                          {isOwner &&
                            selected.status === "active" &&
                            !operation.linkedTransferId && (
                              <Button
                                aria-label={`${text.correctOperation}: ${operation.symbol ?? text[operation.kind] ?? operation.kind}`}
                                disabled={busy === "correction"}
                                onClick={() => {
                                  setCorrectingOperation(operation);
                                  setCorrectionKind(operation.kind);
                                }}
                                type="button"
                                variant="ghost"
                              >
                                {text.correct}
                              </Button>
                            )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="life-finance__empty">{text.noOperations}</p>}
          </section>
        </>
      )}

      {isOwner && (
        <details className="life-finance-panel">
          <summary>{text.newPortfolio}</summary>
          <form className="life-finance-form" onSubmit={submitPortfolio}>
            <TextField label={text.name} maxLength={100} name="name" required />
            <TextField
              label={text.currency}
              maxLength={3}
              name="currency"
              onChange={(event) => {
                setPortfolioCurrency(event.target.value.toUpperCase());
                setCashAccountId("");
              }}
              required
              value={portfolioCurrency}
            />
            {eligibleCashAccounts.length ? (
              <label className="life-field">
                <span className="life-field__label">{text.brokerCashAccount}</span>
                <select
                  className="life-input"
                  onChange={(event) => setCashAccountId(event.target.value)}
                  required
                  value={cashAccountId}
                >
                  <option value="">—</option>
                  {eligibleCashAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p className="life-finance__empty">{text.noBrokerCashAccount}</p>
            )}
            <Button
              disabled={busy === "portfolio" || eligibleCashAccounts.length === 0 || !cashAccountId}
              type="submit"
            >
              {text.savePortfolio}
            </Button>
          </form>
        </details>
      )}
    </section>
  );
};

const formatQuantity = (atoms) => {
  const whole = Math.floor(atoms / 100_000_000);
  const fraction = String(atoms % 100_000_000).padStart(8, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : String(whole);
};

FinanceInvestmentsPanel.propTypes = {
  accountBalances: PropTypes.arrayOf(PropTypes.object),
  accounts: PropTypes.arrayOf(PropTypes.object).isRequired,
  isOwner: PropTypes.bool.isRequired,
  onDataChanged: PropTypes.func,
  tenantId: PropTypes.string.isRequired,
};

export default FinanceInvestmentsPanel;
