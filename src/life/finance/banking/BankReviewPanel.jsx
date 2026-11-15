import { useEffect, useMemo, useState } from "react";
import i18next from "i18next";
import PropTypes from "prop-types";
import { Button } from "../../components/index.js";
import {
  formatFinanceDate,
  formatFinanceMoney,
} from "../financeFormatting.js";
import { bankingApi } from "./bankingApi.js";
import { getBankingMessages } from "./bankingText.js";

const errorCode = (error) =>
  error?.response?.data?.code || error?.message || "FINANCE_BANK_REVIEW_FAILED";

const kindLabel = (kind, text) =>
  ({
    possible_duplicate: text.possibleDuplicate,
    pending: text.pendingTransaction,
    identity_conflict: text.identityConflict,
    invalid: text.invalidTransaction,
    unknown_status: text.unknownStatus,
    cancelled: text.cancelled,
  })[kind] ?? kind;

const candidateDescription = (candidate, text) => {
  const transaction = candidate.transaction;
  return (
    transaction?.description ||
    (candidate.kind === "pending"
      ? text.pendingTransaction
      : kindLabel(candidate.kind, text))
  );
};

export const BankReviewPanel = ({ tenantId, accounts, isOwner, active }) => {
  const text = getBankingMessages();
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [decisionError, setDecisionError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingCandidateId, setPendingCandidateId] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedMatches, setSelectedMatches] = useState({});
  const accountsById = useMemo(
    () => new Map(accounts.map((account) => [account.id, account])),
    [accounts],
  );
  const locale = i18next.language?.startsWith("it") ? "it-IT" : "en-GB";

  useEffect(() => {
    if (!active || !tenantId) return undefined;
    const controller = new AbortController();
    let activeRequest = true;
    setLoading(true);
    setLoadError("");
    Promise.resolve()
      .then(() =>
        bankingApi.listConnections(tenantId, controller.signal),
      )
      .then(async (connections) => {
        const groups = await Promise.all(
          connections.map(async (connection) =>
            bankingApi.listReviewCandidates(
              tenantId,
              connection.id,
              controller.signal,
            ),
          ),
        );
        if (activeRequest) setCandidates(groups.flat());
      })
      .catch((error) => {
        if (activeRequest && error.name !== "CanceledError") {
          setLoadError(errorCode(error));
        }
      })
      .finally(() => {
        if (activeRequest) setLoading(false);
      });
    return () => {
      activeRequest = false;
      controller.abort();
    };
  }, [active, tenantId, reloadKey]);

  const decide = async (candidate, decision) => {
    setPendingCandidateId(candidate.id);
    setDecisionError("");
    setNotice("");
    try {
      const selectedMatchId = selectedMatches[candidate.id];
      await bankingApi.decideReviewCandidate(
        tenantId,
        candidate.id,
        decision,
        decision === "link"
          ? selectedMatchId || candidate.candidateTransactions?.[0]?.id
          : undefined,
      );
      setNotice(text.decisionSaved);
      setReloadKey((current) => current + 1);
    } catch (error) {
      setDecisionError(errorCode(error));
    } finally {
      setPendingCandidateId("");
    }
  };

  if (!active) return null;

  return (
    <section
      aria-labelledby="life-bank-review-title"
      className="life-bank-review"
    >
      <header className="life-finance__section-heading">
        <div>
          <h2 id="life-bank-review-title">{text.reviewTitle}</h2>
          <p>{text.reviewIntro}</p>
        </div>
      </header>
      {!isOwner && (
        <p className="life-bank-notice" role="note">
          {text.readOnlyMember}
        </p>
      )}
      {loadError && (
        <p className="life-bank-error" role="alert">
          {text.reviewLoadError} <code>{loadError}</code>
          <Button
            onClick={() => setReloadKey((current) => current + 1)}
            variant="secondary"
          >
            {text.tryAgain}
          </Button>
        </p>
      )}
      {decisionError && (
        <p className="life-bank-error" role="alert">
          {text.decisionError} <code>{decisionError}</code>
        </p>
      )}
      {notice && (
        <p className="life-bank-success" role="status">
          {notice}
        </p>
      )}
      {loading ? (
        <p role="status">{text.loading}</p>
      ) : candidates.length ? (
        <div className="life-bank-review-list">
          {candidates.map((candidate) => {
            const transaction = candidate.transaction;
            const linkedAccount = accountsById.get(candidate.financeAccountId);
            const existing = candidate.candidateTransactions ?? [];
            const canResolveMatch =
              candidate.kind === "possible_duplicate" && existing.length > 0;
            const canImport =
              candidate.kind === "possible_duplicate" &&
              transaction?.status === "BOOK";
            return (
              <article
                className="life-bank-review-item"
                data-candidate-kind={candidate.kind}
                key={candidate.id}
              >
                <header className="life-bank-review-item__header">
                  <div>
                    <span
                      className="life-bank-status"
                      data-status={candidate.status}
                    >
                      {kindLabel(candidate.kind, text)}
                    </span>
                    <h3>{candidateDescription(candidate, text)}</h3>
                    {transaction?.counterparty && (
                      <p>{transaction.counterparty}</p>
                    )}
                  </div>
                  {transaction?.amountMinor !== undefined && (
                    <strong>
                      {formatFinanceMoney(
                        transaction.amountMinor,
                        transaction.currency,
                        locale,
                      )}
                    </strong>
                  )}
                </header>
                <dl className="life-bank-review-meta">
                  {transaction?.bookingDate && (
                    <div>
                      <dt>{text.bookingDate}</dt>
                      <dd>{formatFinanceDate(transaction.bookingDate, locale)}</dd>
                    </div>
                  )}
                  <div>
                    <dt>{text.account}</dt>
                    <dd>
                      {linkedAccount?.name ||
                        `${text.account} · ${transaction?.currency || ""}`}
                    </dd>
                  </div>
                  <div>
                    <dt>{text.runStatus}</dt>
                    <dd>{candidate.status}</dd>
                  </div>
                </dl>

                {canResolveMatch && (
                  <div className="life-bank-review-matches">
                    <h4>{text.existingMatches}</h4>
                    <label className="life-field">
                      <span className="life-field__label">{text.selectMatch}</span>
                      <select
                        className="life-input"
                        onChange={(event) =>
                          setSelectedMatches((current) => ({
                            ...current,
                            [candidate.id]: event.target.value,
                          }))
                        }
                        value={
                          selectedMatches[candidate.id] || existing[0]?.id || ""
                        }
                      >
                        {existing.map((match) => (
                          <option key={match.id} value={match.id}>
                            {match.bookingDate} · {match.description}
                            {match.counterparty ? ` · ${match.counterparty}` : ""}{" "}
                            ·{" "}
                            {formatFinanceMoney(
                              match.amountMinor,
                              match.currency,
                              locale,
                            )}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}

                {isOwner && (
                  <div className="life-bank-actions">
                    {canResolveMatch && (
                      <Button
                        disabled={pendingCandidateId === candidate.id}
                        onClick={() => void decide(candidate, "link")}
                        variant="secondary"
                      >
                        {text.linkMatch}
                      </Button>
                    )}
                    {canImport && (
                      <Button
                        disabled={pendingCandidateId === candidate.id}
                        onClick={() => void decide(candidate, "import_distinct")}
                      >
                        {text.importDistinct}
                      </Button>
                    )}
                    <Button
                      disabled={pendingCandidateId === candidate.id}
                      onClick={() => void decide(candidate, "ignore")}
                      variant="ghost"
                    >
                      {text.ignore}
                    </Button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="life-finance__empty">{text.noReviewItems}</p>
      )}
    </section>
  );
};

BankReviewPanel.propTypes = {
  tenantId: PropTypes.string.isRequired,
  accounts: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      name: PropTypes.string.isRequired,
    }),
  ).isRequired,
  isOwner: PropTypes.bool.isRequired,
  active: PropTypes.bool.isRequired,
};
