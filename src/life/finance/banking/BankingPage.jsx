import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import i18next from "i18next";
import PropTypes from "prop-types";
import { Button, Modal, TextField } from "../../components/index.js";
import { useLife } from "../../LifeProvider.jsx";
import { financeApi } from "../financeApi.js";
import { bankingApi } from "./bankingApi.js";
import {
  BankBalancePanel,
  BankSyncControls,
  BankSyncHistory,
} from "./BankSyncPanels.jsx";
import { getBankingMessages } from "./bankingText.js";
import "./banking.css";

const errorCode = (error) =>
  error?.response?.data?.code || error?.message || "ENABLE_BANKING_REQUEST_FAILED";

const statusLabel = (status, text) =>
  ({
    authorized: text.authorized,
    linked: text.linked,
    unlinked: text.unlinked,
    excluded: text.excluded,
    expired: text.expired,
    revoked: text.revoked,
    revocation_pending: text.revocationPending,
    superseded: text.superseded,
    error: text.error,
  })[status] ?? status;

const formatDate = (value) =>
  value
    ? new Intl.DateTimeFormat(
        i18next.language?.startsWith("it") ? "it-IT" : "en-GB",
        { dateStyle: "medium", timeStyle: "short" },
      ).format(new Date(value))
    : "";

const makeIdempotencyKey = () => {
  if (!globalThis.crypto?.randomUUID) {
    throw new Error("Secure idempotency keys are unavailable in this browser.");
  }
  return globalThis.crypto.randomUUID();
};

const maximumConsentOptions = (maximumSeconds) => {
  const maximum = Math.min(maximumSeconds, 180 * 24 * 60 * 60);
  const options = [30, 90, 180]
    .map((days) => Math.min(days * 24 * 60 * 60, maximum))
    .filter((seconds) => seconds >= 60);
  if (maximum >= 60 && !options.includes(maximum)) options.push(maximum);
  return [...new Set(options)].sort((left, right) => left - right);
};

const bankTypeToFinanceType = (type) =>
  ({
    CACC: "checking",
    SVGS: "savings",
    CARD: "payment_card",
    CASH: "cash",
  })[type] ?? "checking";

const ConnectionAccount = ({
  tenantId,
  connection,
  accountLink,
  financeAccounts,
  position,
  isOwner,
  providerAvailable,
  reloadKey,
  onChange,
}) => {
  const text = getBankingMessages();
  const [financeAccountId, setFinanceAccountId] = useState(
    accountLink.financeAccountId || "",
  );
  const [newAccountName, setNewAccountName] = useState("");
  const [newAccountType, setNewAccountType] = useState(
    bankTypeToFinanceType(accountLink.cashAccountType),
  );
  const [creating, setCreating] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createdUnlinkedAccount, setCreatedUnlinkedAccount] = useState(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const accountIdempotencyKey = useRef("");
  const canOperate =
    isOwner &&
    connection.status === "authorized" &&
    new Date(connection.consentExpiresAt).getTime() > Date.now();
  const linkedFinanceAccount = financeAccounts.find(
    (account) => account.id === accountLink.financeAccountId,
  );
  const matchingAccounts = financeAccounts.filter(
    (account) =>
      account.status === "active" && account.currency === accountLink.currency,
  );
  const accountType =
    text.accountTypes[accountLink.cashAccountType] || text.unknownAccountType;
  const isExcluded = accountLink.status === "excluded";
  const mapped = Boolean(accountLink.financeAccountId);

  const linkAccount = async (targetId) => {
    setPending(true);
    setError("");
    try {
      await bankingApi.linkAccount(
        tenantId,
        connection.id,
        accountLink.id,
        targetId,
      );
      setCreatedUnlinkedAccount(null);
      setShowCreateForm(false);
      await onChange();
    } catch (requestError) {
      setError(errorCode(requestError));
    } finally {
      setPending(false);
    }
  };

  const createAndLinkAccount = async (event) => {
    event.preventDefault();
    setCreating(true);
    setError("");
    try {
      if (!accountIdempotencyKey.current) {
        accountIdempotencyKey.current = makeIdempotencyKey();
      }
      const created = await financeApi.createAccount(
        tenantId,
        {
          name: newAccountName,
          type: newAccountType,
          currency: accountLink.currency,
        },
        accountIdempotencyKey.current,
      );
      setCreatedUnlinkedAccount(created);
      setShowCreateForm(false);
      setFinanceAccountId(created.id);
      await linkAccount(created.id);
      accountIdempotencyKey.current = "";
      setNewAccountName("");
    } catch (requestError) {
      setError(errorCode(requestError));
    } finally {
      setCreating(false);
    }
  };

  const setExcluded = async (excluded) => {
    setPending(true);
    setError("");
    try {
      await bankingApi.setAccountExcluded(
        tenantId,
        connection.id,
        accountLink.id,
        excluded,
      );
      await onChange();
    } catch (requestError) {
      setError(errorCode(requestError));
    } finally {
      setPending(false);
    }
  };

  const [unlinkPending, setUnlinkPending] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const unlinkAccount = async () => {
    setUnlinkPending(true);
    setError("");
    try {
      await bankingApi.unlinkAccount(
        tenantId,
        connection.id,
        accountLink.id,
      );
      setConfirmUnlink(false);
      await onChange();
    } catch (requestError) {
      setError(errorCode(requestError));
    } finally {
      setUnlinkPending(false);
    }
  };

  return (
    <article
      className="life-bank-account"
      data-account-link-status={accountLink.status}
    >
      <header className="life-bank-account__header">
        <div>
          <h4>
            {linkedFinanceAccount?.name ||
              `${text.account} ${position} · ${accountLink.currency}`}
          </h4>
          <p>
            {accountType} · {accountLink.currency}
          </p>
        </div>
        <span className="life-bank-status" data-status={accountLink.status}>
          {statusLabel(accountLink.status, text)}
        </span>
      </header>

      {accountLink.status === "unlinked" && isOwner && (
        <div className="life-bank-mapping">
          {!showCreateForm ? (
            <>
              {matchingAccounts.length ? (
                <label className="life-field">
                  <span className="life-field__label">{text.chooseAccount}</span>
                  <select
                    className="life-input"
                    onChange={(event) => setFinanceAccountId(event.target.value)}
                    value={financeAccountId}
                  >
                    <option value="">{text.chooseAccount}</option>
                    {matchingAccounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <p className="life-bank-muted">{text.noMatchingAccounts}</p>
              )}
              <div className="life-bank-actions">
                <Button
                  disabled={
                    !canOperate ||
                    !financeAccountId ||
                    pending ||
                    !matchingAccounts.some(
                      (account) => account.id === financeAccountId,
                    )
                  }
                  onClick={() => void linkAccount(financeAccountId)}
                  variant="secondary"
                >
                  {pending ? text.loading : text.link}
                </Button>
                <Button
                  disabled={!canOperate || pending}
                  onClick={() => setShowCreateForm(true)}
                  variant="ghost"
                >
                  {text.createAccount}
                </Button>
              </div>
            </>
          ) : (
            <form className="life-bank-create-form" onSubmit={createAndLinkAccount}>
              <TextField
                label={text.accountName}
                maxLength={120}
                onChange={(event) => setNewAccountName(event.target.value)}
                required
                value={newAccountName}
              />
              <label className="life-field">
                <span className="life-field__label">{text.accountType}</span>
                <select
                  className="life-input"
                  onChange={(event) => setNewAccountType(event.target.value)}
                  value={newAccountType}
                >
                  <option value="checking">{text.checking}</option>
                  <option value="savings">{text.savings}</option>
                  <option value="payment_card">{text.paymentCard}</option>
                  <option value="cash">{text.cash}</option>
                </select>
              </label>
              <p className="life-bank-muted">
                {text.currency}: {accountLink.currency}. No opening balance is created.
              </p>
              <div className="life-bank-actions">
                <Button disabled={!canOperate || creating} type="submit">
                  {creating ? text.loading : text.saveAndLink}
                </Button>
                <Button
                  disabled={creating}
                  onClick={() => setShowCreateForm(false)}
                  type="button"
                  variant="ghost"
                >
                  {text.cancel}
                </Button>
              </div>
            </form>
          )}
        </div>
      )}

      {createdUnlinkedAccount && (
        <div className="life-bank-retry-link" role="status">
          <p>{text.createdUnlinked}</p>
          <Button
            disabled={pending}
            onClick={() => void linkAccount(createdUnlinkedAccount.id)}
            variant="secondary"
          >
            {pending ? text.loading : text.retryLink}
          </Button>
        </div>
      )}

      {mapped && (
        <div className="life-bank-actions">
          {isOwner && (
            <>
              <Button
                disabled={!canOperate || pending}
                onClick={() => void setExcluded(!isExcluded)}
                variant="secondary"
              >
                {isExcluded ? text.include : text.exclude}
              </Button>
              <Button
                disabled={unlinkPending}
                onClick={() => setConfirmUnlink(true)}
                variant="ghost"
              >
                {text.unlink}
              </Button>
            </>
          )}
        </div>
      )}

      {error && (
        <p className="life-bank-error" role="alert">
          {text.mappingError} <code>{error}</code>
        </p>
      )}

      {mapped && (
        <>
          <BankBalancePanel
            financeAccountId={accountLink.financeAccountId}
            reloadKey={reloadKey}
            tenantId={tenantId}
          />
          {accountLink.status === "linked" ? (
            canOperate ? (
              <BankSyncControls
                accountLinkId={accountLink.id}
                connectionId={connection.id}
                enabled={providerAvailable}
                onComplete={onChange}
                tenantId={tenantId}
              />
            ) : (
              <p className="life-bank-muted">{text.providerUnavailable}</p>
            )
          ) : (
            <p className="life-bank-muted">{text.excluded}</p>
          )}
          <BankSyncHistory
            accountLinkId={accountLink.id}
            connectionId={connection.id}
            reloadKey={reloadKey}
            tenantId={tenantId}
          />
        </>
      )}

      {confirmUnlink && (
        <Modal
          actions={null}
          onClose={() => setConfirmUnlink(false)}
          open
          title={text.unlinkTitle}
        >
          <p className="life-bank-modal-copy">{text.unlinkConfirm}</p>
          <div className="life-bank-actions">
            <Button disabled={unlinkPending} onClick={() => void unlinkAccount()}>
              {unlinkPending ? text.loading : text.unlink}
            </Button>
            <Button
              disabled={unlinkPending}
              onClick={() => setConfirmUnlink(false)}
              variant="secondary"
            >
              {text.cancel}
            </Button>
          </div>
        </Modal>
      )}
    </article>
  );
};

ConnectionAccount.propTypes = {
  tenantId: PropTypes.string.isRequired,
  connection: PropTypes.shape({
    id: PropTypes.string.isRequired,
    status: PropTypes.string.isRequired,
    consentExpiresAt: PropTypes.string.isRequired,
  }).isRequired,
  accountLink: PropTypes.shape({
    id: PropTypes.string.isRequired,
    financeAccountId: PropTypes.string,
    cashAccountType: PropTypes.string,
    currency: PropTypes.string.isRequired,
    status: PropTypes.string.isRequired,
  }).isRequired,
  financeAccounts: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      name: PropTypes.string.isRequired,
      type: PropTypes.string.isRequired,
      currency: PropTypes.string.isRequired,
      status: PropTypes.string.isRequired,
    }),
  ).isRequired,
  position: PropTypes.number.isRequired,
  isOwner: PropTypes.bool.isRequired,
  providerAvailable: PropTypes.bool.isRequired,
  reloadKey: PropTypes.number.isRequired,
  onChange: PropTypes.func.isRequired,
};

export const BankingPage = ({
  tenantId,
  accounts,
  isOwner,
  onDataChanged,
}) => {
  const { context } = useLife();
  const text = getBankingMessages();
  const [configuration, setConfiguration] = useState(null);
  const [connections, setConnections] = useState([]);
  const [details, setDetails] = useState(null);
  const [selectedConnectionId, setSelectedConnectionId] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [detailsReloadKey, setDetailsReloadKey] = useState(0);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [pendingAction, setPendingAction] = useState("");
  const [connectDialog, setConnectDialog] = useState(false);
  const [country, setCountry] = useState("IT");
  const [psuType, setPsuType] = useState("personal");
  const [catalog, setCatalog] = useState([]);
  const [catalogSearched, setCatalogSearched] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [selectedBankKey, setSelectedBankKey] = useState("");
  const [authMethod, setAuthMethod] = useState("");
  const [consentSeconds, setConsentSeconds] = useState("");
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [authorizationDraft, setAuthorizationDraft] = useState(null);
  const [renewalConnection, setRenewalConnection] = useState(null);
  const [confirmAction, setConfirmAction] = useState("");

  const reload = useCallback(async () => {
    setReloadKey((current) => current + 1);
    setDetailsReloadKey((current) => current + 1);
    onDataChanged?.();
  }, [onDataChanged]);

  useEffect(() => {
    if (!tenantId) {
      setConfiguration(null);
      setConnections([]);
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setLoadError("");
    Promise.all([
      bankingApi.getConfiguration(tenantId, controller.signal),
      bankingApi.listConnections(tenantId, controller.signal),
    ])
      .then(([nextConfiguration, nextConnections]) => {
        if (!active) return;
        setConfiguration(nextConfiguration);
        setConnections(nextConnections);
        if (
          selectedConnectionId &&
          !nextConnections.some((connection) => connection.id === selectedConnectionId)
        ) {
          setSelectedConnectionId("");
          setDetails(null);
        }
      })
      .catch((requestError) => {
        if (active && requestError.name !== "CanceledError") {
          setLoadError(errorCode(requestError));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [tenantId, reloadKey, selectedConnectionId]);

  useEffect(() => {
    if (!tenantId || !selectedConnectionId) {
      setDetails(null);
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    setDetails(null);
    bankingApi
      .getConnection(tenantId, selectedConnectionId, controller.signal)
      .then((result) => {
        if (active) setDetails(result);
      })
      .catch((requestError) => {
        if (active && requestError.name !== "CanceledError") {
          setActionError(errorCode(requestError));
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [tenantId, selectedConnectionId, detailsReloadKey]);

  const selectedBank = useMemo(
    () =>
      catalog.find(
        (bank) => `${bank.country}:${bank.name}` === selectedBankKey,
      ),
    [catalog, selectedBankKey],
  );
  const filteredCatalog = useMemo(() => {
    const search = catalogSearch.trim().toLocaleLowerCase();
    return catalog.filter(
      (bank) =>
        !search ||
        bank.name.toLocaleLowerCase().includes(search) ||
        bank.country.toLocaleLowerCase().includes(search),
    );
  }, [catalog, catalogSearch]);
  const providerAvailable =
    configuration?.enabled === true && configuration?.configured === true;

  const openConnectionDialog = (connectionToRenew = null) => {
    setRenewalConnection(connectionToRenew);
    setCountry(connectionToRenew?.aspsp?.country || "IT");
    setPsuType(connectionToRenew?.psuType || "personal");
    setCatalog([]);
    setCatalogSearched(false);
    setCatalogSearch("");
    setSelectedBankKey("");
    setAuthMethod("");
    setConsentSeconds("");
    setCatalogError("");
    setAuthorizationDraft(null);
    setConnectDialog(true);
  };

  const loadCatalog = async (event) => {
    event.preventDefault();
    setCatalogLoading(true);
    setCatalogError("");
    setCatalog([]);
    setCatalogSearched(false);
    setSelectedBankKey("");
    try {
      const result = await bankingApi.listAspsps(tenantId, {
        country: country.trim().toUpperCase(),
        psuType,
      });
      setCatalog(result.aspsps);
      setCatalogSearched(true);
      if (renewalConnection) {
        const renewedBank = result.aspsps.find(
          (bank) =>
            bank.name === renewalConnection.aspsp.name &&
            bank.country === renewalConnection.aspsp.country,
        );
        if (renewedBank) {
          setSelectedBankKey(
            `${renewedBank.country}:${renewedBank.name}`,
          );
        }
      }
    } catch (requestError) {
      setCatalogError(errorCode(requestError));
    } finally {
      setCatalogLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedBank) {
      setConsentSeconds("");
      return;
    }
    const defaultSeconds = Math.min(
      90 * 24 * 60 * 60,
      selectedBank.maximumConsentValidity,
    );
    setConsentSeconds(String(defaultSeconds >= 60 ? defaultSeconds : ""));
    setAuthMethod("");
  }, [selectedBank]);

  useEffect(() => {
    if (!selectedBank) {
      setConsentSeconds("");
      return;
    }
    const defaultSeconds = Math.min(
      90 * 24 * 60 * 60,
      selectedBank.maximumConsentValidity,
    );
    setConsentSeconds(String(defaultSeconds >= 60 ? defaultSeconds : ""));
    setAuthMethod("");
  }, [selectedBank]);

  const reviewAuthorization = () => {
    if (!selectedBank || !consentSeconds) return;
    setAuthorizationDraft({
      bank: selectedBank,
      consentValiditySeconds: Number(consentSeconds),
      ...(authMethod ? { authMethod } : {}),
      ...(renewalConnection
        ? { renewalConnectionId: renewalConnection.id }
        : {}),
    });
  };

  const beginAuthorization = async () => {
    if (!authorizationDraft) return;
    setPendingAction("authorization");
    setActionError("");
    try {
      const result = await bankingApi.startAuthorization(tenantId, {
        aspspName: authorizationDraft.bank.name,
        country: authorizationDraft.bank.country,
        psuType,
        consentValiditySeconds: authorizationDraft.consentValiditySeconds,
        ...(authorizationDraft.authMethod
          ? { authMethod: authorizationDraft.authMethod }
          : {}),
        ...(authorizationDraft.renewalConnectionId
          ? { renewalConnectionId: authorizationDraft.renewalConnectionId }
          : {}),
      });
      const authorizationUrl = new URL(result.authorizationUrl);
      if (
        authorizationUrl.protocol !== "https:" ||
        authorizationUrl.hostname !== "auth.enablebanking.com"
      ) {
        throw new Error("ENABLE_BANKING_REDIRECT_REJECTED");
      }
      window.location.assign(authorizationUrl.href);
    } catch (requestError) {
      setActionError(errorCode(requestError));
      setPendingAction("");
    }
  };

  const refreshConsent = async (connectionId) => {
    setPendingAction(`consent-${connectionId}`);
    setActionError("");
    setNotice("");
    try {
      const result = await bankingApi.getConsentStatus(tenantId, connectionId);
      setNotice(`${text.consentUpdated} ${statusLabel(result.status, text)}`);
      await reload();
    } catch (requestError) {
      setActionError(`${text.refreshError} ${errorCode(requestError)}`);
    } finally {
      setPendingAction("");
    }
  };

  const performConfirmAction = async () => {
    if (!confirmAction || !selectedConnectionId) return;
    setPendingAction(confirmAction);
    setActionError("");
    try {
      if (confirmAction === "revoke") {
        await bankingApi.revokeConnection(tenantId, selectedConnectionId);
      }
      setConfirmAction("");
      await reload();
    } catch (requestError) {
      setActionError(`${text.revokeError} ${errorCode(requestError)}`);
    } finally {
      setPendingAction("");
    }
  };

  if (!tenantId) {
    return <p className="life-bank-muted">{text.emptyWorkspace}</p>;
  }
  if (loading && !configuration && !loadError) {
    return (
      <p className="life-notice" role="status">
        {text.loading}
      </p>
    );
  }
  if (loadError && !configuration) {
    return (
      <section className="life-card" role="alert">
        <p>{text.loadError}</p>
        <code>{loadError}</code>
        <Button onClick={() => setReloadKey((current) => current + 1)} variant="secondary">
          {text.tryAgain}
        </Button>
      </section>
    );
  }

  return (
    <section aria-labelledby="life-bank-title" className="life-bank">
      <header className="life-bank__heading">
        <div>
          <p className="life-eyebrow">{context?.tenant?.name || "Life Finance"}</p>
          <h2 id="life-bank-title">{text.title}</h2>
          <p className="life-page-heading__description">{text.description}</p>
        </div>
        {isOwner && (
          <Button
            disabled={!providerAvailable}
            onClick={() => openConnectionDialog()}
          >
            {text.connectBank}
          </Button>
        )}
      </header>

      {!providerAvailable && (
        <p className="life-bank-notice" role="status">
          {configuration?.enabled ? text.notConfigured : text.disabled}
        </p>
      )}
      {!isOwner && (
        <p className="life-bank-notice" role="note">
          {text.readOnlyMember}
        </p>
      )}
      {actionError && (
        <p className="life-bank-error" role="alert">
          {actionError}
        </p>
      )}
      {notice && (
        <p className="life-bank-success" role="status">
          {notice}
        </p>
      )}
      {loadError && configuration && (
        <p className="life-bank-error" role="alert">
          {text.loadError} <code>{loadError}</code>
        </p>
      )}

      {connections.length === 0 ? (
        <p className="life-finance__empty">{text.noConnections}</p>
      ) : (
        <div className="life-bank-connection-list">
          {connections.map((connection) => {
            const isSelected = selectedConnectionId === connection.id;
            return (
              <article
                className="life-bank-connection"
                data-connection-status={connection.status}
                key={connection.id}
              >
                <header className="life-bank-connection__header">
                  <div>
                    <p className="life-eyebrow">
                      {connection.aspsp.country} · {connection.environment}
                    </p>
                    <h3>{connection.aspsp.name}</h3>
                    <p>
                      {text.expires}: {formatDate(connection.consentExpiresAt)}
                    </p>
                  </div>
                  <span className="life-bank-status" data-status={connection.status}>
                    {statusLabel(connection.status, text)}
                  </span>
                </header>
                <div className="life-bank-connection__actions">
                  <Button
                    aria-expanded={isSelected}
                    onClick={() =>
                      setSelectedConnectionId(isSelected ? "" : connection.id)
                    }
                    variant="secondary"
                  >
                    {isSelected ? text.closeDetails : text.manage}
                  </Button>
                  {isOwner && (
                    <>
                      {connection.status === "authorized" && providerAvailable && (
                        <Button
                          disabled={pendingAction === `consent-${connection.id}`}
                          onClick={() => void refreshConsent(connection.id)}
                          variant="ghost"
                        >
                          {pendingAction === `consent-${connection.id}`
                            ? text.loading
                            : text.refreshConsent}
                        </Button>
                      )}
                      {providerAvailable &&
                        ["authorized", "expired"].includes(connection.status) && (
                          <Button
                            onClick={() => openConnectionDialog(connection)}
                            variant="ghost"
                          >
                            {text.renew}
                          </Button>
                        )}
                      {providerAvailable &&
                        !["revoked", "superseded", "revocation_pending"].includes(
                          connection.status,
                        ) && (
                          <Button
                            onClick={() => {
                              setSelectedConnectionId(connection.id);
                              setConfirmAction("revoke");
                            }}
                            variant="ghost"
                          >
                            {text.revoke}
                          </Button>
                        )}
                    </>
                  )}
                  <span className="life-bank-connection__count">
                    {connection.accountCount} {text.accountLinks}
                  </span>
                </div>

                {isSelected && (
                  <div className="life-bank-connection__details">
                    {details?.connection.id === connection.id ? (
                      details.accounts.length ? (
                        details.accounts.map((accountLink, index) => (
                          <ConnectionAccount
                            accountLink={accountLink}
                            connection={connection}
                            financeAccounts={accounts}
                            isOwner={isOwner}
                            key={accountLink.id}
                            onChange={reload}
                            position={index + 1}
                            providerAvailable={providerAvailable}
                            reloadKey={reloadKey + detailsReloadKey}
                            tenantId={tenantId}
                          />
                        ))
                      ) : (
                        <p className="life-bank-muted">{text.noBankAccounts}</p>
                      )
                    ) : (
                      <p className="life-bank-muted" role="status">
                        {text.loading}
                      </p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {connectDialog && (
        <Modal
          actions={null}
          className="life-bank-modal"
          onClose={() => {
            setConnectDialog(false);
            setAuthorizationDraft(null);
          }}
          open
          title={
            authorizationDraft ? text.reviewAuthorization : text.connectBank
          }
        >
          {authorizationDraft ? (
            <div className="life-bank-authorization-review">
              <h3>{authorizationDraft.bank.name}</h3>
              <p>
                {authorizationDraft.bank.country} ·{" "}
                {psuType === "personal" ? text.personal : text.business}
              </p>
              <p>
                {text.consentDuration}:{" "}
                {text.consentDays(authorizationDraft.consentValiditySeconds)}
              </p>
              <p>{text.authorizationNotice}</p>
              <div className="life-bank-actions">
                <Button
                  disabled={pendingAction === "authorization"}
                  onClick={() => void beginAuthorization()}
                >
                  {pendingAction === "authorization"
                    ? text.loading
                    : text.continueToBank}
                </Button>
                <Button
                  disabled={pendingAction === "authorization"}
                  onClick={() => setAuthorizationDraft(null)}
                  variant="secondary"
                >
                  {text.cancel}
                </Button>
              </div>
              {actionError && (
                <p className="life-bank-error" role="alert">
                  {text.authorizationError} <code>{actionError}</code>
                </p>
              )}
            </div>
          ) : (
            <div className="life-bank-connect-form">
              <form className="life-bank-catalog-form" onSubmit={loadCatalog}>
                <TextField
                  autoComplete="country"
                  label={text.country}
                  maxLength={2}
                  onChange={(event) =>
                    setCountry(event.target.value.toUpperCase())
                  }
                  required
                  value={country}
                />
                <label className="life-field">
                  <span className="life-field__label">{text.psuType}</span>
                  <select
                    className="life-input"
                    onChange={(event) => setPsuType(event.target.value)}
                    value={psuType}
                  >
                    <option value="personal">{text.personal}</option>
                    <option value="business">{text.business}</option>
                  </select>
                </label>
                <Button disabled={catalogLoading} type="submit" variant="secondary">
                  {catalogLoading ? text.loading : text.searchBanks}
                </Button>
              </form>
              {catalogError && (
                <p className="life-bank-error" role="alert">
                  {text.searchError} <code>{catalogError}</code>
                </p>
              )}
              {catalogSearched && (
                <>
                  <TextField
                    label={text.search}
                    onChange={(event) => setCatalogSearch(event.target.value)}
                    type="search"
                    value={catalogSearch}
                  />
                  <label className="life-field">
                    <span className="life-field__label">{text.selectBank}</span>
                    <select
                      className="life-input"
                      onChange={(event) =>
                        setSelectedBankKey(event.target.value)
                      }
                      value={selectedBankKey}
                    >
                      <option value="">{text.selectBank}</option>
                      {filteredCatalog.map((bank) => (
                        <option
                          key={`${bank.country}:${bank.name}`}
                          value={`${bank.country}:${bank.name}`}
                        >
                          {bank.name} · {bank.country}
                        </option>
                      ))}
                    </select>
                  </label>
                  {filteredCatalog.length === 0 && (
                    <p className="life-bank-muted">{text.noBanks}</p>
                  )}
                </>
              )}
              {selectedBank && (
                <>
                  <label className="life-field">
                    <span className="life-field__label">{text.authMethod}</span>
                    <select
                      className="life-input"
                      onChange={(event) => setAuthMethod(event.target.value)}
                      value={authMethod}
                    >
                      <option value="">{text.defaultAuthMethod}</option>
                      {selectedBank.authMethods
                        .filter(
                          (method) =>
                            method.psu_type === psuType &&
                            method.hidden_method !== true &&
                            method.name,
                        )
                        .map((method) => (
                          <option key={method.name} value={method.name}>
                            {method.name}
                            {method.approach ? ` · ${method.approach}` : ""}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="life-field">
                    <span className="life-field__label">
                      {text.consentDuration}
                    </span>
                    <select
                      className="life-input"
                      onChange={(event) => setConsentSeconds(event.target.value)}
                      value={consentSeconds}
                    >
                      {maximumConsentOptions(
                        selectedBank.maximumConsentValidity,
                      ).map((seconds) => (
                        <option key={seconds} value={seconds}>
                          {text.consentDays(seconds)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {maximumConsentOptions(
                    selectedBank.maximumConsentValidity,
                  ).length === 0 && (
                    <p className="life-bank-error" role="alert">
                      {text.consentUnavailable}
                    </p>
                  )}
                </>
              )}
              <div className="life-bank-actions">
                <Button
                  disabled={
                    !selectedBank ||
                    !consentSeconds ||
                    maximumConsentOptions(
                      selectedBank.maximumConsentValidity,
                    ).length === 0
                  }
                  onClick={reviewAuthorization}
                >
                  {text.reviewAuthorization}
                </Button>
                <Button
                  onClick={() => {
                    setConnectDialog(false);
                    setAuthorizationDraft(null);
                  }}
                  variant="secondary"
                >
                  {text.cancel}
                </Button>
              </div>
            </div>
          )}
        </Modal>
      )}

      {confirmAction === "revoke" && (
        <Modal
          actions={null}
          onClose={() => setConfirmAction("")}
          open
          title={text.revokeTitle}
        >
          <p className="life-bank-modal-copy">{text.revokeConfirm}</p>
          <div className="life-bank-actions">
            <Button
              disabled={pendingAction === "revoke"}
              onClick={() => void performConfirmAction()}
            >
              {pendingAction === "revoke" ? text.loading : text.confirm}
            </Button>
            <Button
              disabled={pendingAction === "revoke"}
              onClick={() => setConfirmAction("")}
              variant="secondary"
            >
              {text.cancel}
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
};

BankingPage.propTypes = {
  tenantId: PropTypes.string.isRequired,
  accounts: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      name: PropTypes.string.isRequired,
      type: PropTypes.string.isRequired,
      currency: PropTypes.string.isRequired,
      status: PropTypes.string.isRequired,
    }),
  ).isRequired,
  isOwner: PropTypes.bool.isRequired,
  onDataChanged: PropTypes.func,
};
