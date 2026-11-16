import { useEffect, useState } from "react";
import i18next from "i18next";
import PropTypes from "prop-types";
import { Button, TextField } from "../components/index.js";
import { financeApi } from "./financeApi.js";
import { formatFinanceMoney, getFinanceDateKey } from "./financeFormatting.js";

const copy = {
  en: {
    title: "Net worth",
    subtitle: "Recorded balances and user-entered valuations, kept separate by currency.",
    asOf: "As of",
    refresh: "Update",
    cash: "Accounts",
    investmentCash: "Investment cash",
    securities: "Securities",
    assets: "Assets",
    liabilities: "Liabilities",
    netWorth: "Net worth",
    knownSubtotal: "Known subtotal (partial)",
    partial: "Partial — some balances or valuations are unavailable.",
    noItems: "Nothing recorded yet.",
    unvalued: "No valuation as of this date",
    history: "Valuation history",
    addAsset: "Add asset",
    addLiability: "Add liability",
    name: "Name",
    type: "Type",
    currency: "Currency",
    value: "Value",
    balance: "Outstanding balance",
    date: "Valuation date",
    note: "Note (optional)",
    property: "Property",
    vehicle: "Vehicle",
    valuable: "Valuable",
    mortgage: "Mortgage",
    loan: "Loan",
    creditCard: "Credit card",
    other: "Other",
    save: "Save",
    archive: "Archive",
    restore: "Restore",
    addValuation: "Add valuation",
    loading: "Loading balance sheet…",
    loadError: "Balance sheet could not be loaded.",
    saveError: "The change could not be saved.",
    ownership: "Ownership share",
    annualInterest: "Annual interest rate (%)",
    monthlyPayment: "Monthly payment",
    termMonths: "Term (months)",
    loanStartDate: "Loan start date",
    amortization: "Indicative amortization",
    paymentScheduleNote: "Projection from the selected date; actual lender schedules may differ.",
    linkPayment: "Link an existing ledger movement",
    chooseTransaction: "Choose an expense movement",
    principal: "Principal",
    interest: "Interest",
    fees: "Fees",
    recordPayment: "Link payment",
    paymentHistory: "Linked payments",
    noTransactions: "No eligible expense movements are loaded.",
    loadMoreTransactions: "Load more movements",
    reportingCurrency: "Reporting currency",
    convertedNetWorth: "Converted known subtotal",
    missingFx: "No dated exchange rate for",
    fxTitle: "Manual exchange rates",
    fxSubtitle: "Rates are stored with their effective date and apply only from that date onward.",
    baseCurrency: "Base currency",
    quoteCurrency: "Quote currency",
    exchangeRate: "Rate (1 base = quote)",
    effectiveDate: "Effective date",
    fxNote: "Note (optional)",
    addFxRate: "Add exchange rate",
    noFxRates: "No exchange rates recorded yet.",
    grossValue: "Total property value",
  },
  it: {
    title: "Patrimonio netto",
    subtitle: "Saldi e valutazioni inserite dall'utente, separate per valuta.",
    asOf: "Al",
    refresh: "Aggiorna",
    cash: "Conti",
    investmentCash: "Liquidità investimenti",
    securities: "Titoli",
    assets: "Attività",
    liabilities: "Passività",
    netWorth: "Patrimonio netto",
    knownSubtotal: "Subtotale noto (parziale)",
    partial: "Parziale — alcuni saldi o valori non sono disponibili.",
    noItems: "Nessun elemento registrato.",
    unvalued: "Nessuna valutazione a questa data",
    history: "Storico valutazioni",
    addAsset: "Aggiungi attività",
    addLiability: "Aggiungi passività",
    name: "Nome",
    type: "Tipo",
    currency: "Valuta",
    value: "Valore",
    balance: "Debito residuo",
    date: "Data valutazione",
    note: "Nota (facoltativa)",
    property: "Immobile",
    vehicle: "Veicolo",
    valuable: "Bene di valore",
    mortgage: "Mutuo",
    loan: "Prestito",
    creditCard: "Carta di credito",
    other: "Altro",
    save: "Salva",
    archive: "Archivia",
    restore: "Ripristina",
    addValuation: "Aggiungi valutazione",
    loading: "Caricamento patrimonio…",
    loadError: "Impossibile caricare il patrimonio.",
    saveError: "Impossibile salvare la modifica.",
    ownership: "Quota di proprietà",
    annualInterest: "Tasso annuo (%)",
    monthlyPayment: "Rata mensile",
    termMonths: "Durata (mesi)",
    loanStartDate: "Data inizio mutuo",
    amortization: "Piano di ammortamento indicativo",
    paymentScheduleNote: "Proiezione dalla data selezionata; il piano effettivo della banca può differire.",
    linkPayment: "Collega un movimento esistente",
    chooseTransaction: "Scegli un movimento di uscita",
    principal: "Capitale",
    interest: "Interessi",
    fees: "Commissioni",
    recordPayment: "Collega rata",
    paymentHistory: "Rate collegate",
    noTransactions: "Nessun movimento di uscita idoneo caricato.",
    loadMoreTransactions: "Carica altri movimenti",
    reportingCurrency: "Valuta di riferimento",
    convertedNetWorth: "Subtotale noto convertito",
    missingFx: "Manca un tasso datato per",
    fxTitle: "Tassi di cambio manuali",
    fxSubtitle: "I tassi sono salvati con la data di validità e applicati solo da quella data in poi.",
    baseCurrency: "Valuta base",
    quoteCurrency: "Valuta quotata",
    exchangeRate: "Tasso (1 base = quotata)",
    effectiveDate: "Data di validità",
    fxNote: "Nota (facoltativa)",
    addFxRate: "Aggiungi tasso",
    noFxRates: "Nessun tasso di cambio registrato.",
    grossValue: "Valore totale dell'immobile",
  },
};

const getCopy = () =>
  copy[i18next.language?.startsWith("it") ? "it" : "en"];

const createIdempotencyKey = () => {
  if (!globalThis.crypto?.randomUUID) {
    throw new Error("Secure idempotency keys are not available in this browser.");
  }
  return globalThis.crypto.randomUUID();
};

const FinanceNetWorthPanel = ({ tenantId, isOwner }) => {
  const text = getCopy();
  const locale = i18next.language?.startsWith("it") ? "it-IT" : "en-GB";
  const [asOf, setAsOf] = useState(getFinanceDateKey());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [assetKind, setAssetKind] = useState("property");
  const [liabilityKind, setLiabilityKind] = useState("mortgage");
  const [reportingCurrency, setReportingCurrency] = useState("EUR");
  const [transactions, setTransactions] = useState([]);
  const [nextTransactionCursor, setNextTransactionCursor] = useState("");
  const [fxRates, setFxRates] = useState([]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setLoadError("");
    financeApi
      .loadBalanceSheet(tenantId, {
        asOf,
        reportingCurrency,
        signal: controller.signal,
      })
      .then((result) => {
        if (active) {
          setData(result);
          setTransactions(result.transactions);
          setNextTransactionCursor(result.nextTransactionCursor || "");
          setFxRates(result.fxRates);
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
  }, [tenantId, asOf, reportingCurrency, reloadKey]);

  const submitRecord = (event, recordType) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const payload = {
      name: String(formData.get("name") || ""),
      kind: String(formData.get("kind") || ""),
      currency: String(formData.get("currency") || "").toUpperCase(),
      [recordType === "asset" ? "value" : "balance"]: String(
        formData.get("amount") || "",
      ),
      valuationDate: String(formData.get("valuationDate") || ""),
    };
    if (recordType === "asset" && payload.kind === "property") {
      payload.ownershipPercent = String(
        formData.get("ownershipPercent") || "100",
      );
    }
    if (recordType === "liability" && payload.kind === "mortgage") {
      const mortgageTerms = {
        annualInterestRatePercent: String(
          formData.get("annualInterestRatePercent") || "",
        ),
        monthlyPayment: String(formData.get("monthlyPayment") || ""),
        termMonths: String(formData.get("termMonths") || ""),
        startDate: String(formData.get("startDate") || ""),
      };
      if (Object.values(mortgageTerms).some(Boolean)) {
        payload.mortgageTerms = mortgageTerms;
      }
    }
    const note = String(formData.get("note") || "").trim();
    if (note) payload.note = note;
    void runAction(
      `${recordType}-create`,
      () =>
        recordType === "asset"
          ? financeApi.createAsset(tenantId, payload, createIdempotencyKey())
          : financeApi.createLiability(
              tenantId,
              payload,
              createIdempotencyKey(),
            ),
    );
    event.currentTarget.reset();
  };

  const submitMortgagePayment = (event, record) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const payload = {
      transactionId: String(formData.get("transactionId") || ""),
      principal: String(formData.get("principal") || ""),
      interest: String(formData.get("interest") || ""),
      fees: String(formData.get("fees") || ""),
    };
    void runAction(
      `mortgage-payment-${record.id}`,
      () =>
        financeApi.createMortgagePayment(
          tenantId,
          record.id,
          payload,
          createIdempotencyKey(),
        ),
    );
    event.currentTarget.reset();
  };

  const submitFxRate = (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const payload = {
      baseCurrency: String(formData.get("baseCurrency") || "").toUpperCase(),
      quoteCurrency: String(formData.get("quoteCurrency") || "").toUpperCase(),
      rate: String(formData.get("rate") || ""),
      effectiveDate: String(formData.get("effectiveDate") || ""),
    };
    const note = String(formData.get("fxNote") || "").trim();
    if (note) payload.note = note;
    void runAction("fx-rate-create", () =>
      financeApi.createFxRate(tenantId, payload, createIdempotencyKey()),
    );
    event.currentTarget.reset();
  };

  const loadMoreLinkTransactions = async () => {
    if (!nextTransactionCursor) return;
    setBusy("transactions");
    setActionError("");
    try {
      const result = await financeApi.loadMoreTransactions(
        tenantId,
        nextTransactionCursor,
      );
      setTransactions((current) => [...current, ...result.transactions]);
      setNextTransactionCursor(result.nextCursor || "");
    } catch (error) {
      setActionError(error?.response?.data?.code || error.message);
    } finally {
      setBusy("");
    }
  };

  const submitValuation = (event, recordType, record) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const payload = {
      [recordType === "asset" ? "value" : "balance"]: String(
        formData.get("amount") || "",
      ),
      valuationDate: String(formData.get("valuationDate") || ""),
    };
    const note = String(formData.get("note") || "").trim();
    if (note) payload.note = note;
    void runAction(
      `${recordType}-${record.id}`,
      () =>
        recordType === "asset"
          ? financeApi.addAssetValuation(
              tenantId,
              record.id,
              payload,
              createIdempotencyKey(),
            )
          : financeApi.addLiabilityValuation(
              tenantId,
              record.id,
              payload,
              createIdempotencyKey(),
            ),
    );
    event.currentTarget.reset();
  };

  const runAction = async (action, operation) => {
    setBusy(action);
    setActionError("");
    try {
      await operation();
      setReloadKey((value) => value + 1);
    } catch (error) {
      setActionError(error?.response?.data?.code || error.message);
    } finally {
      setBusy("");
    }
  };

  const renderForm = (recordType) => {
    const isAsset = recordType === "asset";
    return (
      <form
        className="life-finance-form life-net-worth-form"
        onSubmit={(event) => submitRecord(event, recordType)}
      >
        <TextField label={text.name} maxLength={100} name="name" required />
        <label className="life-field">
          <span className="life-field__label">{text.type}</span>
          <select
            className="life-input"
            name="kind"
            onChange={(event) =>
              isAsset
                ? setAssetKind(event.target.value)
                : setLiabilityKind(event.target.value)
            }
            required
            value={isAsset ? assetKind : liabilityKind}
          >
            {isAsset ? (
              <>
                <option value="property">{text.property}</option>
                <option value="vehicle">{text.vehicle}</option>
                <option value="valuable">{text.valuable}</option>
                <option value="other">{text.other}</option>
              </>
            ) : (
              <>
                <option value="mortgage">{text.mortgage}</option>
                <option value="loan">{text.loan}</option>
                <option value="credit_card">{text.creditCard}</option>
                <option value="other">{text.other}</option>
              </>
            )}
          </select>
        </label>
        {isAsset && assetKind === "property" && (
          <TextField
            defaultValue="100"
            inputMode="decimal"
            label={text.ownership}
            max="100"
            min="0.01"
            name="ownershipPercent"
            required
            step="0.01"
            type="number"
          />
        )}
        {!isAsset && liabilityKind === "mortgage" && (
          <>
            <TextField
              inputMode="decimal"
              label={text.annualInterest}
              max="1000"
              min="0"
              name="annualInterestRatePercent"
              step="0.01"
              type="number"
            />
            <TextField
              inputMode="decimal"
              label={text.monthlyPayment}
              min="0.01"
              name="monthlyPayment"
              step="any"
              type="number"
            />
            <TextField
              label={text.termMonths}
              max="600"
              min="1"
              name="termMonths"
              step="1"
              type="number"
            />
            <TextField
              label={text.loanStartDate}
              name="startDate"
              type="date"
            />
          </>
        )}
        <TextField
          defaultValue="EUR"
          label={text.currency}
          maxLength={3}
          name="currency"
          required
        />
        <TextField
          inputMode="decimal"
          label={isAsset ? text.value : text.balance}
          min={isAsset ? "0.01" : "0"}
          name="amount"
          required
          step="any"
          type="number"
        />
        <TextField
          defaultValue={getFinanceDateKey()}
          label={text.date}
          name="valuationDate"
          required
          type="date"
        />
        <TextField label={text.note} maxLength={200} name="note" />
        <Button disabled={busy === `${recordType}-create`} type="submit">
          {text.save}
        </Button>
      </form>
    );
  };

  const renderRecord = (record, recordType) => {
    const isAsset = recordType === "asset";
    const amount = isAsset
      ? record.valuation?.ownedValueMinor ?? record.valuation?.valueMinor
      : record.valuation?.balanceMinor;
    const eligibleTransactions = transactions.filter(
      (transaction) =>
        transaction.status === "booked" &&
        transaction.amountMinor < 0 &&
        transaction.currency === record.currency &&
        !transaction.transferId &&
        !transaction.mortgagePaymentId,
    );
    const updateStatus = record.status === "active" ? "archived" : "active";
    const update = isAsset ? financeApi.updateAsset : financeApi.updateLiability;
    return (
      <article className="life-net-worth-record" key={record.id}>
        <div className="life-net-worth-record__heading">
          <div>
            <h3>{record.name}</h3>
            <small>
              {text[record.kind === "credit_card" ? "creditCard" : record.kind] ??
                record.kind}{" "}
              · {record.currency}
              {isAsset && record.kind === "property" && (
                <> · {text.ownership}: {(record.ownershipBasisPoints / 100).toFixed(2)}%</>
              )}
            </small>
          </div>
          {amount === undefined ? (
            <strong>{text.unvalued}</strong>
          ) : (
            <strong>
              {formatFinanceMoney(amount, record.currency, locale)}
            </strong>
          )}
        </div>
        {record.valuation && (
          <small>
            {text.asOf} {record.valuation.valuationDate}
          </small>
        )}
        {record.valuations.length > 0 && (
          <details>
            <summary>{text.history}</summary>
            <ul className="life-net-worth-history">
              {record.valuations.map((valuation) => (
                <li key={valuation.id}>
                  <span>{valuation.valuationDate}</span>
                  <span>
                    {formatFinanceMoney(
                      isAsset
                        ? valuation.ownedValueMinor ?? valuation.valueMinor
                        : valuation.balanceMinor,
                      record.currency,
                      locale,
                    )}
                  </span>
                  {valuation.note && <small>{valuation.note}</small>}
                </li>
              ))}
            </ul>
          </details>
        )}
        {isAsset &&
          record.kind === "property" &&
          record.valuation &&
          record.ownershipBasisPoints < 10_000 && (
            <small>
              {text.grossValue}:{" "}
              {formatFinanceMoney(
                record.valuation.valueMinor,
                record.currency,
                locale,
              )}
            </small>
          )}
        {!isAsset &&
          record.kind === "mortgage" &&
          record.mortgageTerms &&
          record.amortization && (
            <details>
              <summary>{text.amortization}</summary>
              <p>{text.paymentScheduleNote}</p>
              <ol className="life-net-worth-history">
                {record.amortization.schedule.slice(0, 6).map((payment) => (
                  <li key={payment.date}>
                    <span>{payment.date}</span>
                    <span>
                      {formatFinanceMoney(payment.paymentMinor, record.currency, locale)}
                    </span>
                    <small>
                      {text.principal}: {formatFinanceMoney(payment.principalMinor, record.currency, locale)}
                      {" · "}
                      {text.interest}: {formatFinanceMoney(payment.interestMinor, record.currency, locale)}
                    </small>
                  </li>
                ))}
              </ol>
              <p>{record.amortization.status}</p>
            </details>
          )}
        {!isAsset && record.kind === "mortgage" && (
          <details>
            <summary>{text.paymentHistory}</summary>
            {record.mortgagePayments?.length ? (
              <ul className="life-net-worth-history">
                {record.mortgagePayments.map((payment) => (
                  <li key={payment.id}>
                    <span>{payment.paymentDate}</span>
                    <small>
                      {text.principal}: {formatFinanceMoney(payment.principalMinor, record.currency, locale)}
                      {" · "}
                      {text.interest}: {formatFinanceMoney(payment.interestMinor, record.currency, locale)}
                      {" · "}
                      {text.fees}: {formatFinanceMoney(payment.feesMinor, record.currency, locale)}
                    </small>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="life-finance__empty">{text.noItems}</p>
            )}
          </details>
        )}
        {isOwner &&
          record.status === "active" &&
          !isAsset &&
          record.kind === "mortgage" && (
            <details>
              <summary>{text.linkPayment}</summary>
              <form
                className="life-finance-form life-net-worth-form"
                onSubmit={(event) => submitMortgagePayment(event, record)}
              >
                <label className="life-field">
                  <span className="life-field__label">{text.chooseTransaction}</span>
                  <select className="life-input" name="transactionId" required>
                    <option value="">{text.chooseTransaction}</option>
                    {eligibleTransactions.map((transaction) => (
                      <option key={transaction.id} value={transaction.id}>
                        {transaction.bookingDate} · {transaction.description} ·{" "}
                        {formatFinanceMoney(transaction.amountMinor, transaction.currency, locale)}
                      </option>
                    ))}
                  </select>
                </label>
                <TextField
                  inputMode="decimal"
                  label={text.principal}
                  min="0"
                  name="principal"
                  required
                  step="any"
                  type="number"
                />
                <TextField
                  inputMode="decimal"
                  label={text.interest}
                  min="0"
                  name="interest"
                  required
                  step="any"
                  type="number"
                />
                <TextField
                  inputMode="decimal"
                  label={text.fees}
                  min="0"
                  name="fees"
                  required
                  step="any"
                  type="number"
                />
                {!eligibleTransactions.length && (
                  <p className="life-finance__empty">{text.noTransactions}</p>
                )}
                {nextTransactionCursor && (
                  <Button
                    disabled={busy === "transactions"}
                    onClick={() => void loadMoreLinkTransactions()}
                    type="button"
                    variant="secondary"
                  >
                    {text.loadMoreTransactions}
                  </Button>
                )}
                <Button
                  disabled={
                    busy === `mortgage-payment-${record.id}` ||
                    !eligibleTransactions.length
                  }
                  type="submit"
                >
                  {text.recordPayment}
                </Button>
              </form>
            </details>
          )}
        {isOwner && record.status === "active" && (
          <details>
            <summary>{text.addValuation}</summary>
            <form
              className="life-finance-form life-net-worth-form"
              onSubmit={(event) =>
                submitValuation(event, recordType, record)
              }
            >
              <TextField
                inputMode="decimal"
                label={isAsset ? text.value : text.balance}
                min={isAsset ? "0.01" : "0"}
                name="amount"
                required
                step="any"
                type="number"
              />
              <TextField
                defaultValue={getFinanceDateKey()}
                label={text.date}
                name="valuationDate"
                required
                type="date"
              />
              <TextField label={text.note} maxLength={200} name="note" />
              <Button disabled={busy === `${recordType}-${record.id}`} type="submit">
                {text.save}
              </Button>
            </form>
          </details>
        )}
        {isOwner && (
          <Button
            disabled={busy === `${recordType}-status-${record.id}`}
            onClick={() =>
              void runAction(
                `${recordType}-status-${record.id}`,
                () =>
                  update(tenantId, record.id, {
                    status: updateStatus,
                  }),
              )
            }
            variant="ghost"
          >
            {record.status === "active" ? text.archive : text.restore}
          </Button>
        )}
      </article>
    );
  };

  return (
    <section className="life-finance life-net-worth" aria-labelledby="life-net-worth-title">
      <header className="life-finance__header">
        <div>
          <h2 id="life-net-worth-title">{text.title}</h2>
          <p className="life-page-heading__description">{text.subtitle}</p>
        </div>
        <div className="life-net-worth__as-of">
          <TextField
            label={text.asOf}
            name="asOf"
            onChange={(event) => setAsOf(event.target.value)}
            type="date"
            value={asOf}
          />
          <TextField
            label={text.reportingCurrency}
            maxLength={3}
            name="reportingCurrency"
            onChange={(event) =>
              setReportingCurrency(event.target.value.toUpperCase())
            }
            value={reportingCurrency}
          />
        </div>
      </header>

      {actionError && (
        <p className="life-finance__notice life-finance__notice--error" role="alert">
          {text.saveError} <code>{actionError}</code>
        </p>
      )}
      {loadError && (
        <p className="life-finance__notice life-finance__notice--error" role="alert">
          {text.loadError} <code>{loadError}</code>
        </p>
      )}
      {loading && <p role="status">{text.loading}</p>}

      {data && (
        <section
          aria-label={text.netWorth}
          className="life-net-worth__totals"
        >
          {data.netWorth.currencies.map((item) => (
            <article className="life-finance-panel" key={item.currency}>
              <div className="life-finance__section-heading">
                <h2>{item.status === "partial" ? text.knownSubtotal : text.netWorth}</h2>
                <strong>{item.currency}</strong>
              </div>
              <strong className="life-net-worth__total">
                {formatFinanceMoney(
                  item.knownNetWorthMinor,
                  item.currency,
                  locale,
                )}
              </strong>
              <dl className="life-net-worth__breakdown">
                <div><dt>{text.cash}</dt><dd>{formatFinanceMoney(item.cashMinor, item.currency, locale)}</dd></div>
                <div><dt>{text.investmentCash}</dt><dd>{formatFinanceMoney(item.investmentCashMinor ?? 0, item.currency, locale)}</dd></div>
                <div><dt>{text.securities}</dt><dd>{formatFinanceMoney(item.securitiesValueMinor ?? 0, item.currency, locale)}</dd></div>
                <div><dt>{text.assets}</dt><dd>{formatFinanceMoney(item.assetsMinor, item.currency, locale)}</dd></div>
                <div><dt>{text.liabilities}</dt><dd>−{formatFinanceMoney(item.liabilitiesMinor, item.currency, locale)}</dd></div>
              </dl>
              {item.status === "partial" && <p role="status">{text.partial}</p>}
            </article>
          ))}
          {!data.netWorth.currencies.length && (
            <p className="life-finance__empty">{text.noItems}</p>
          )}
        </section>
      )}

      {data?.netWorth.converted && (
        <section
          aria-label={text.convertedNetWorth}
          className="life-finance-panel life-net-worth__converted"
        >
          <div className="life-finance__section-heading">
            <h2>{text.convertedNetWorth}</h2>
            <strong>{data.netWorth.converted.currency}</strong>
          </div>
          <strong className="life-net-worth__total">
            {formatFinanceMoney(
              data.netWorth.converted.knownNetWorthMinor,
              data.netWorth.converted.currency,
              locale,
            )}
          </strong>
          {data.netWorth.converted.status === "partial" && (
            <p role="status">
              {text.partial}
              {data.netWorth.converted.missingCurrencies.map((currency) => (
                <span key={currency}>
                  {" "}
                  {text.missingFx} {currency}.
                </span>
              ))}
            </p>
          )}
          {data.netWorth.converted.conversionRates.map((rate) => (
            <small key={`${rate.fromCurrency}-${rate.toCurrency}`}>
              1 {rate.fromCurrency} = {rate.rate} {rate.toCurrency} ·{" "}
              {rate.effectiveDate}
            </small>
          ))}
        </section>
      )}

      <div className="life-net-worth__columns">
        {[
          ["assets", text.assets, data?.assets ?? [], "asset"],
          ["liabilities", text.liabilities, data?.liabilities ?? [], "liability"],
        ].map(([key, heading, records, type]) => (
          <section className="life-finance-panel" key={key}>
            <div className="life-finance__section-heading">
              <h2>{heading}</h2>
            </div>
            {isOwner && renderForm(type)}
            {records.length ? (
              <div className="life-net-worth__records">
                {records.map((record) => renderRecord(record, type))}
              </div>
            ) : (
              <p className="life-finance__empty">{text.noItems}</p>
            )}
          </section>
        ))}
      </div>

      <section
        aria-labelledby="life-finance-fx-title"
        className="life-finance-panel life-net-worth__fx"
      >
        <div className="life-finance__section-heading">
          <div>
            <h2 id="life-finance-fx-title">{text.fxTitle}</h2>
            <p className="life-page-heading__description">{text.fxSubtitle}</p>
          </div>
        </div>
        {isOwner && (
          <form
            className="life-finance-form life-net-worth-form"
            onSubmit={submitFxRate}
          >
            <TextField
              defaultValue="EUR"
              label={text.baseCurrency}
              maxLength={3}
              name="baseCurrency"
              required
            />
            <TextField
              defaultValue="USD"
              label={text.quoteCurrency}
              maxLength={3}
              name="quoteCurrency"
              required
            />
            <TextField
              inputMode="decimal"
              label={text.exchangeRate}
              min="0.00000001"
              name="rate"
              required
              step="any"
              type="number"
            />
            <TextField
              defaultValue={getFinanceDateKey()}
              label={text.effectiveDate}
              name="effectiveDate"
              required
              type="date"
            />
            <TextField
              label={text.fxNote}
              maxLength={200}
              name="fxNote"
            />
            <Button disabled={busy === "fx-rate-create"} type="submit">
              {text.addFxRate}
            </Button>
          </form>
        )}
        {fxRates.length ? (
          <ul className="life-net-worth-history">
            {fxRates.map((rate) => (
              <li key={rate.id}>
                <span>{rate.effectiveDate}</span>
                <span>
                  1 {rate.baseCurrency} = {rate.rate} {rate.quoteCurrency}
                </span>
                {rate.note && <small>{rate.note}</small>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="life-finance__empty">{text.noFxRates}</p>
        )}
      </section>
    </section>
  );
};

FinanceNetWorthPanel.propTypes = {
  isOwner: PropTypes.bool.isRequired,
  tenantId: PropTypes.string.isRequired,
};

export default FinanceNetWorthPanel;
