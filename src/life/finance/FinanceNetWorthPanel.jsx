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

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setLoadError("");
    financeApi
      .loadBalanceSheet(tenantId, { asOf, signal: controller.signal })
      .then((result) => {
        if (active) setData(result);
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
  }, [tenantId, asOf, reloadKey]);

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
          <select className="life-input" name="kind" required>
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
      ? record.valuation?.valueMinor
      : record.valuation?.balanceMinor;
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
                      isAsset ? valuation.valueMinor : valuation.balanceMinor,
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
    </section>
  );
};

FinanceNetWorthPanel.propTypes = {
  isOwner: PropTypes.bool.isRequired,
  tenantId: PropTypes.string.isRequired,
};

export default FinanceNetWorthPanel;
