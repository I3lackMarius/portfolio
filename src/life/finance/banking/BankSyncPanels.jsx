import { useEffect, useRef, useState } from "react";
import i18next from "i18next";
import PropTypes from "prop-types";
import { Button } from "../../components/index.js";
import {
  formatFinanceMoney,
  getFinanceDateKey,
} from "../financeFormatting.js";
import { bankingApi } from "./bankingApi.js";
import { getBankingMessages } from "./bankingText.js";

const getErrorCode = (error) =>
  error?.response?.data?.code || error?.message || "FINANCE_BANK_SYNC_FAILED";

const makeIdempotencyKey = () => {
  if (!globalThis.crypto?.randomUUID) {
    throw new Error("Secure idempotency keys are unavailable in this browser.");
  }
  return globalThis.crypto.randomUUID();
};

const dateDaysAgo = (days) => {
  const date = new Date(`${getFinanceDateKey()}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
};

const dateTime = (value, locale) =>
  value
    ? new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value))
    : "";

export const BankSyncHistory = ({
  tenantId,
  connectionId,
  accountLinkId,
  reloadKey,
}) => {
  const text = getBankingMessages();
  const locale = i18next.language?.startsWith("it") ? "it-IT" : "en-GB";
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!tenantId) return undefined;
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError("");
    bankingApi
      .listSyncRuns(tenantId, connectionId, accountLinkId, controller.signal)
      .then((result) => {
        if (active) setRuns(result);
      })
      .catch((requestError) => {
        if (active && requestError.name !== "CanceledError") {
          setError(getErrorCode(requestError));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [tenantId, connectionId, accountLinkId, reloadKey]);

  return (
    <section aria-label={text.syncHistory} className="life-bank-subpanel">
      <h4>{text.syncHistory}</h4>
      {loading ? (
        <p role="status">{text.loading}</p>
      ) : error ? (
        <p className="life-bank-error" role="alert">
          {error}
        </p>
      ) : runs.length ? (
        <ol className="life-bank-run-list">
          {runs.map((run) => (
            <li key={run.id}>
              <div>
                <strong>
                  {run.mode === "incremental"
                    ? text.incrementalSync
                    : text.initialSync}
                </strong>
                <span>
                  {text.requestedRange}: {run.requestedFrom} – {run.requestedTo}
                </span>
                <span>
                  {dateTime(run.completedAt || run.startedAt, locale)}
                </span>
              </div>
              <div className="life-bank-run-list__meta">
                <span data-run-status={run.status}>
                  {text.runStatus}: {run.status}
                </span>
                <span>
                  {text.imported}: {run.counts?.imported ?? 0}
                </span>
                <span>
                  {text.duplicates}: {run.counts?.duplicates ?? 0}
                </span>
                <span>
                  {text.pending}: {run.counts?.pending ?? 0}
                </span>
                <span>
                  {text.reviewCandidates}: {run.counts?.reviewCandidates ?? 0}
                </span>
                {run.counts?.invalid > 0 && (
                  <span>
                    {text.invalid}: {run.counts.invalid}
                  </span>
                )}
                {run.errorCode && (
                  <code className="life-bank-error">{run.errorCode}</code>
                )}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="life-bank-muted">{text.noRuns}</p>
      )}
    </section>
  );
};

BankSyncHistory.propTypes = {
  tenantId: PropTypes.string.isRequired,
  connectionId: PropTypes.string.isRequired,
  accountLinkId: PropTypes.string.isRequired,
  reloadKey: PropTypes.number.isRequired,
};

export const BankSyncControls = ({
  tenantId,
  connectionId,
  accountLinkId,
  enabled,
  onComplete,
}) => {
  const text = getBankingMessages();
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const keys = useRef(new Map());

  const run = async (mode, from, to) => {
    const payload =
      mode === "incremental" ? { mode } : { mode, from, to };
    if (mode === "initial" && (!from || !to || from > to)) {
      setError("FINANCE_BANK_SYNC_DATE_INVALID");
      return;
    }

    const payloadKey = JSON.stringify(payload);
    let idempotencyKey = keys.current.get(payloadKey);
    if (!idempotencyKey) {
      try {
        idempotencyKey = makeIdempotencyKey();
      } catch (keyError) {
        setError(keyError.message);
        return;
      }
      keys.current.set(payloadKey, idempotencyKey);
    }

    setPending(mode);
    setError("");
    setNotice("");
    try {
      await bankingApi.synchronizeAccount(
        tenantId,
        connectionId,
        accountLinkId,
        payload,
        idempotencyKey,
      );
      keys.current.delete(payloadKey);
      setNotice(text.syncSuccess);
      onComplete();
    } catch (requestError) {
      setError(getErrorCode(requestError));
    } finally {
      setPending("");
    }
  };

  return (
    <section aria-label={text.sync} className="life-bank-subpanel">
      <h4>{text.sync}</h4>
      <p className="life-bank-muted">{text.syncRangeNotice}</p>
      <form
        className="life-bank-sync-form"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void run("initial", String(form.get("from")), String(form.get("to")));
        }}
      >
        <label className="life-field">
          <span className="life-field__label">{text.from}</span>
          <input
            className="life-input"
            defaultValue={dateDaysAgo(90)}
            max={getFinanceDateKey()}
            name="from"
            required
            type="date"
          />
        </label>
        <label className="life-field">
          <span className="life-field__label">{text.to}</span>
          <input
            className="life-input"
            defaultValue={getFinanceDateKey()}
            max={getFinanceDateKey()}
            name="to"
            required
            type="date"
          />
        </label>
        <div className="life-bank-sync-form__actions">
          <Button
            disabled={!enabled || Boolean(pending)}
            type="submit"
            variant="secondary"
          >
            {pending === "initial" ? text.syncing : text.initialSync}
          </Button>
          <Button
            disabled={!enabled || Boolean(pending)}
            onClick={() => void run("incremental")}
            type="button"
          >
            {pending === "incremental" ? text.syncing : text.incrementalSync}
          </Button>
        </div>
      </form>
      {error && (
        <p className="life-bank-error" role="alert">
          {text.syncError} <code>{error}</code>
        </p>
      )}
      {notice && (
        <p className="life-bank-success" role="status">
          {notice}
        </p>
      )}
    </section>
  );
};

BankSyncControls.propTypes = {
  tenantId: PropTypes.string.isRequired,
  connectionId: PropTypes.string.isRequired,
  accountLinkId: PropTypes.string.isRequired,
  enabled: PropTypes.bool.isRequired,
  onComplete: PropTypes.func.isRequired,
};

export const BankBalancePanel = ({
  tenantId,
  financeAccountId,
  reloadKey,
}) => {
  const text = getBankingMessages();
  const [balanceData, setBalanceData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError("");
    bankingApi
      .getAccountBalances(tenantId, financeAccountId, controller.signal)
      .then((result) => {
        if (active) setBalanceData(result);
      })
      .catch((requestError) => {
        if (active && requestError.name !== "CanceledError") {
          setError(getErrorCode(requestError));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [tenantId, financeAccountId, reloadKey]);

  if (loading) {
    return (
      <p className="life-bank-muted" role="status">
        {text.loading}
      </p>
    );
  }
  if (error) {
    return (
      <p className="life-bank-error" role="alert">
        {text.balanceError} <code>{error}</code>
      </p>
    );
  }

  const comparison = balanceData?.comparison;
  return (
    <section aria-label={text.accountBalance} className="life-bank-subpanel">
      <h4>{text.accountBalance}</h4>
      <dl className="life-bank-balance-grid">
        <div>
          <dt>{text.ledger}</dt>
          <dd>
            {balanceData?.ledger?.status === "available"
              ? formatFinanceMoney(
                  balanceData.ledger.amountMinor,
                  balanceData.currency,
                )
              : text.unavailable}
          </dd>
        </div>
        {comparison?.status === "comparison_only" && (
          <>
            <div>
              <dt>{text.bankSnapshot}</dt>
              <dd>
                {formatFinanceMoney(
                  comparison.bankAmountMinor,
                  balanceData.currency,
                )}
              </dd>
              <small>{comparison.referenceDate}</small>
            </div>
            <div>
              <dt>{text.comparison}</dt>
              <dd>
                {formatFinanceMoney(
                  comparison.differenceMinor,
                  balanceData.currency,
                )}
              </dd>
            </div>
          </>
        )}
      </dl>
      <p className="life-bank-muted">{text.notReconciled}</p>
      {balanceData?.snapshots?.length ? (
        <ul className="life-bank-snapshot-list">
          {balanceData.snapshots.slice(0, 4).map((snapshot) => (
            <li key={`${snapshot.balanceType}-${snapshot.capturedAt}`}>
              <span>
                {snapshot.balanceType}
                {snapshot.referenceDate ? ` · ${snapshot.referenceDate}` : ""}
              </span>
              <strong>
                {formatFinanceMoney(snapshot.amountMinor, snapshot.currency)}
              </strong>
              <small>{dateTime(snapshot.capturedAt)}</small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="life-bank-muted">{text.noSnapshots}</p>
      )}
      {comparison?.status !== "comparison_only" && (
        <p className="life-bank-muted">
          {comparison?.reason || text.unavailable}
        </p>
      )}
    </section>
  );
};

BankBalancePanel.propTypes = {
  tenantId: PropTypes.string.isRequired,
  financeAccountId: PropTypes.string.isRequired,
  reloadKey: PropTypes.number.isRequired,
};
