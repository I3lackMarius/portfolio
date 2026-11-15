import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { bankingApi } from "./bankingApi.js";
import { getBankingMessages } from "./bankingText.js";

const errorCode = (error) =>
  error?.response?.data?.code || error?.message || "ENABLE_BANKING_CALLBACK_FAILED";

export const BankingCallbackPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const text = getBankingMessages();
  const callbackRef = useRef(undefined);
  const processedRef = useRef(false);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");

  useLayoutEffect(() => {
    if (callbackRef.current !== undefined) return;
    const query = new URLSearchParams(location.search);
    callbackRef.current = {
      state: query.get("state") || "",
      code: query.get("code") || "",
      error: query.get("error") || "",
    };
    if (location.search) {
      navigate(location.pathname, { replace: true });
    }
  }, [location.pathname, location.search, navigate]);

  useEffect(() => {
    if (processedRef.current || callbackRef.current === undefined) return;
    processedRef.current = true;
    const { state: callbackState, code, error: providerError } =
      callbackRef.current;
    if (!callbackState || (!code && !providerError)) {
      setStatus("error");
      setError("missing");
      return;
    }
    bankingApi
      .processCallback({
        state: callbackState,
        ...(code ? { code } : {}),
        ...(providerError ? { error: providerError } : {}),
      })
      .then((result) => {
        setStatus(result.status === "cancelled" ? "cancelled" : "success");
      })
      .catch((requestError) => {
        setStatus("error");
        setError(errorCode(requestError));
      });
  }, []);

  const message =
    status === "loading"
      ? text.callbackLoading
      : status === "success"
        ? text.callbackSuccess
        : status === "cancelled"
          ? text.callbackCancelled
          : error === "missing"
            ? text.callbackMissing
            : `${text.callbackError} ${error}`;

  return (
    <section
      aria-labelledby="life-bank-callback-title"
      className="life-card life-bank-callback"
      data-callback-status={status}
    >
      <p className="life-eyebrow">{text.title}</p>
      <h1 id="life-bank-callback-title">{text.callbackTitle}</h1>
      <p aria-live="polite" role={status === "error" ? "alert" : "status"}>
        {message}
      </p>
      {status !== "loading" && (
        <Link
          className="life-button life-button--secondary"
          to="/private/modules/finance"
        >
          {text.backToFinance}
        </Link>
      )}
    </section>
  );
};
