import { useEffect, useMemo, useState } from "react";
import i18next from "i18next";
import PropTypes from "prop-types";
import { MetricCard } from "../components/index.js";
import { financeApi } from "./financeApi.js";
import { formatFinanceMoney, getFinanceDateKey } from "./financeFormatting.js";

const emptyAssumptions = () => ({
  horizonMonths: "12",
  initialCash: "0",
  initialInvestment: "0",
  initialDebt: "0",
  monthlyIncome: "0",
  monthlyFixedExpense: "0",
  monthlyVariableExpense: "0",
  monthlyExtraordinaryExpense: "0",
  monthlyInvestmentContribution: "0",
  monthlyDebtPayment: "0",
  monthlyDebtPrincipal: "0",
  annualReturnPercent: "0",
  annualInflationPercent: "0",
});

const moneyFields = [
  ["initialCash", "Initial cash"],
  ["initialInvestment", "Initial investment"],
  ["initialDebt", "Initial debt"],
  ["monthlyIncome", "Monthly income"],
  ["monthlyFixedExpense", "Monthly fixed expenses"],
  ["monthlyVariableExpense", "Monthly variable expenses"],
  ["monthlyExtraordinaryExpense", "Monthly extraordinary expenses"],
  ["monthlyInvestmentContribution", "Monthly investment contribution"],
  ["monthlyDebtPayment", "Monthly debt payment"],
  ["monthlyDebtPrincipal", "Monthly debt principal"],
];

const minorUnits = (value, currency) => {
  const digits = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).resolvedOptions().maximumFractionDigits;
  const fraction = digits ? `(?:\\.(\\d{1,${digits}}))?` : "";
  const match = new RegExp(`^(0|[1-9]\\d*)${fraction}$`).exec(value.trim());
  if (!match) throw new Error("Enter a non-negative decimal amount.");
  const scale = 10n ** BigInt(digits);
  const fractional = (match[2] || "").padEnd(digits, "0");
  const amount = BigInt(match[0].split(".")[0]) * scale +
    (fractional ? BigInt(fractional) : 0n);
  if (amount > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Amount exceeds the supported range.");
  }
  return Number(amount);
};

const toProjectionInput = (values, currency, { includeCurrency = true } = {}) => {
  const horizonMonths = Number(values.horizonMonths);
  const annualReturnPercent = Number(values.annualReturnPercent);
  const annualInflationPercent = Number(values.annualInflationPercent);
  if (!Number.isInteger(horizonMonths) || horizonMonths < 1 || horizonMonths > 120) {
    throw new Error("Choose a forecast horizon from 1 to 120 months.");
  }
  if (
    !Number.isFinite(annualReturnPercent) ||
    !Number.isFinite(annualInflationPercent) ||
    !Number.isSafeInteger(annualReturnPercent * 100) ||
    !Number.isSafeInteger(annualInflationPercent * 100)
  ) {
    throw new Error("Rates must be entered as percentages with at most two decimal places.");
  }
  const amounts = Object.fromEntries(
    moneyFields.map(([key]) => [
      `${key}Minor`,
      minorUnits(values[key], currency),
    ]),
  );
  return {
    ...(includeCurrency ? { currency } : {}),
    horizonMonths,
    ...amounts,
    annualReturnBasisPoints: annualReturnPercent * 100,
    annualInflationBasisPoints: annualInflationPercent * 100,
  };
};

const errorText = (error) =>
  error?.response?.data?.code || error?.message || "Request failed.";

const formatValue = (value, unit, locale) => {
  if (value === null || value === undefined) return "Not available";
  if (unit === "percent") {
    return new Intl.NumberFormat(locale, {
      maximumFractionDigits: 2,
      style: "percent",
    }).format(value / 100);
  }
  if (unit === "months") {
    return `${new Intl.NumberFormat(locale, {
      maximumFractionDigits: 1,
    }).format(value)} months`;
  }
  return formatFinanceMoney(value, unit, locale);
};

const ProjectionChart = ({ series, currency, locale }) => {
  if (!series?.length) return null;
  const values = series.map(({ nominalNetWorthMinor }) => nominalNetWorthMinor);
  const min = Math.min(0, ...values);
  const max = Math.max(1, ...values);
  const span = max - min || 1;
  const points = values
    .map((value, index) => {
      const x = 12 + (index * 596) / Math.max(1, values.length - 1);
      const y = 164 - ((value - min) / span) * 148;
      return `${x},${y}`;
    })
    .join(" ");
  const finalValue = values.at(-1);
  return (
    <figure className="life-finance-analytics__chart">
      <svg
        aria-label={`Projected net worth in ${currency}`}
        role="img"
        viewBox="0 0 620 180"
      >
        <line x1="12" x2="608" y1="164" y2="164" />
        <polyline points={points} />
      </svg>
      <figcaption>
        Estimated final value: {formatFinanceMoney(finalValue, currency, locale)}
      </figcaption>
    </figure>
  );
};

ProjectionChart.propTypes = {
  series: PropTypes.arrayOf(
    PropTypes.shape({
      month: PropTypes.number,
      nominalNetWorthMinor: PropTypes.number,
    }),
  ).isRequired,
  currency: PropTypes.string.isRequired,
  locale: PropTypes.string.isRequired,
};

const AssumptionFields = ({ id, values, onChange }) => (
  <div className="life-finance-analytics__assumption-grid">
    {moneyFields.map(([key, label]) => (
      <label className="life-field" htmlFor={`${id}-${key}`} key={key}>
        <span className="life-field__label">{label}</span>
        <input
          className="life-input"
          id={`${id}-${key}`}
          min="0"
          onChange={(event) => onChange(key, event.target.value)}
          required
          step="0.01"
          type="number"
          value={values[key]}
        />
      </label>
    ))}
    <label className="life-field" htmlFor={`${id}-horizonMonths`}>
      <span className="life-field__label">Horizon in months</span>
      <input
        className="life-input"
        id={`${id}-horizonMonths`}
        max="120"
        min="1"
        onChange={(event) => onChange("horizonMonths", event.target.value)}
        required
        step="1"
        type="number"
        value={values.horizonMonths}
      />
    </label>
    <label className="life-field" htmlFor={`${id}-annualReturnPercent`}>
      <span className="life-field__label">Effective annual return (%)</span>
      <input
        className="life-input"
        id={`${id}-annualReturnPercent`}
        max="1000"
        min="-100"
        onChange={(event) =>
          onChange("annualReturnPercent", event.target.value)
        }
        required
        step="0.01"
        type="number"
        value={values.annualReturnPercent}
      />
    </label>
    <label className="life-field" htmlFor={`${id}-annualInflationPercent`}>
      <span className="life-field__label">Annual inflation (%)</span>
      <input
        className="life-input"
        id={`${id}-annualInflationPercent`}
        max="1000"
        min="0"
        onChange={(event) =>
          onChange("annualInflationPercent", event.target.value)
        }
        required
        step="0.01"
        type="number"
        value={values.annualInflationPercent}
      />
    </label>
  </div>
);

AssumptionFields.propTypes = {
  id: PropTypes.string.isRequired,
  values: PropTypes.shape({
    horizonMonths: PropTypes.string.isRequired,
    initialCash: PropTypes.string.isRequired,
    initialInvestment: PropTypes.string.isRequired,
    initialDebt: PropTypes.string.isRequired,
    monthlyIncome: PropTypes.string.isRequired,
    monthlyFixedExpense: PropTypes.string.isRequired,
    monthlyVariableExpense: PropTypes.string.isRequired,
    monthlyExtraordinaryExpense: PropTypes.string.isRequired,
    monthlyInvestmentContribution: PropTypes.string.isRequired,
    monthlyDebtPayment: PropTypes.string.isRequired,
    monthlyDebtPrincipal: PropTypes.string.isRequired,
    annualReturnPercent: PropTypes.string.isRequired,
    annualInflationPercent: PropTypes.string.isRequired,
  }).isRequired,
  onChange: PropTypes.func.isRequired,
};

const AnalyticsTable = ({ rows, columns, empty }) => (
  rows.length ? (
    <div className="life-table-scroll">
      <table className="life-table">
        <thead>
          <tr>{columns.map(([key, label]) => <th key={key}>{label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.id || `${row.period || row.month || row.categoryId || "row"}-${index}`}>
              {columns.map(([key]) => (
                <td key={key}>{row[key] ?? "—"}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p className="life-finance__empty">{empty}</p>
  )
);

AnalyticsTable.propTypes = {
  rows: PropTypes.arrayOf(PropTypes.object).isRequired,
  columns: PropTypes.arrayOf(
    PropTypes.arrayOf(PropTypes.string),
  ).isRequired,
  empty: PropTypes.string.isRequired,
};

const FinanceAnalyticsPanel = ({ tenantId }) => {
  const locale = i18next.language?.startsWith("it") ? "it-IT" : "en-GB";
  const [section, setSection] = useState("overview");
  const [period, setPeriod] = useState("current_month");
  const [summary, setSummary] = useState(null);
  const [insights, setInsights] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [forecastValues, setForecastValues] = useState(emptyAssumptions);
  const [forecastResult, setForecastResult] = useState(null);
  const [scenarioValues, setScenarioValues] = useState([
    { id: "base", assumptions: emptyAssumptions() },
  ]);
  const [scenarioResults, setScenarioResults] = useState([]);
  const [scenarioError, setScenarioError] = useState("");
  const [reportType, setReportType] = useState("monthly");
  const [report, setReport] = useState(null);
  const [reportError, setReportError] = useState("");
  const [reportLoading, setReportLoading] = useState(false);

  useEffect(() => {
    if (!tenantId) {
      setSummary(null);
      setInsights(null);
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError("");
    setSummary(null);
    setInsights(null);
    financeApi
      .getAnalyticsSummary(tenantId, {
        period,
        asOf: getFinanceDateKey(),
        signal: controller.signal,
      })
      .then((nextSummary) => {
        if (active) {
          setSummary(nextSummary);
          setInsights({
            insights: nextSummary.insights,
            limitations: [
              "Rules are deterministic and use only available ledger, budget, and valuation data.",
              "No purchase/sale recommendation, bank-age alert, or balance reconciliation is generated.",
            ],
          });
        }
      })
      .catch((requestError) => {
        if (active && requestError.name !== "CanceledError") {
          setError(errorText(requestError));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [period, tenantId]);

  const currencyOptions = useMemo(
    () => [...new Set(summary?.currencies.map(({ currency: code }) => code) || [])],
    [summary],
  );
  const categories = useMemo(
    () =>
      (summary?.currencies || []).flatMap((row) =>
        row.categories.map((category) => ({
          ...category,
          currency: row.currency,
        })),
      ),
    [summary],
  );

  const runForecast = async (event) => {
    event.preventDefault();
    setError("");
    try {
      const result = await financeApi.createAnalyticsForecast(
        tenantId,
        toProjectionInput(forecastValues, currency),
      );
      setForecastResult(result);
    } catch (requestError) {
      setError(errorText(requestError));
    }
  };

  const runScenarios = async (event) => {
    event.preventDefault();
    setScenarioError("");
    try {
      const result = await financeApi.createAnalyticsScenarios(tenantId, {
        currency,
        scenarios: scenarioValues.map(({ id, assumptions }) => ({
          id,
          assumptions: toProjectionInput(assumptions, currency, {
            includeCurrency: false,
          }),
        })),
      });
      setScenarioResults(result.scenarios);
    } catch (requestError) {
      setScenarioError(errorText(requestError));
    }
  };

  const loadReport = async () => {
    setReportLoading(true);
    setReportError("");
    setReport(null);
    try {
      const now = new Date();
      const result = await financeApi.getAnalyticsReports(tenantId, {
        type: reportType,
        month: getFinanceDateKey().slice(0, 7),
        year: String(now.getFullYear()),
        asOf: getFinanceDateKey(),
      });
      setReport(result);
    } catch (requestError) {
      setReportError(errorText(requestError));
    } finally {
      setReportLoading(false);
    }
  };

  const exportReport = async () => {
    setReportError("");
    try {
      const response = await financeApi.exportAnalyticsReport(tenantId, {
        type: reportType,
        month: getFinanceDateKey().slice(0, 7),
        year: String(new Date().getFullYear()),
        asOf: getFinanceDateKey(),
      });
      const url = URL.createObjectURL(response.data);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `life-finance-${reportType}-${getFinanceDateKey()}.csv`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (requestError) {
      setReportError(errorText(requestError));
    }
  };

  const updateScenario = (index, key, value) =>
    setScenarioValues((current) =>
      current.map((scenario, itemIndex) =>
        itemIndex === index
          ? {
              ...scenario,
              assumptions: { ...scenario.assumptions, [key]: value },
            }
          : scenario,
      ),
    );

  const addScenario = (id) => {
    setScenarioValues((current) =>
      current.some((scenario) => scenario.id === id) || current.length >= 3
        ? current
        : [...current, { id, assumptions: emptyAssumptions() }],
    );
    setScenarioResults([]);
  };

  const reportColumns = useMemo(() => {
    if (!report?.rows?.length) return [];
    return Object.keys(report.rows[0]).map((key) => [
      key,
      key.replaceAll(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase()),
    ]);
  }, [report]);

  return (
    <section aria-label="Finance analytics" className="life-finance-analytics">
      <header className="life-finance__section-heading">
        <div>
          <h2>Financial analysis</h2>
          <p>Deterministic views of recorded Finance data and explicit assumptions.</p>
        </div>
        {["overview", "expenses", "insights"].includes(section) && (
          <label className="life-field life-finance-analytics__period">
            <span className="life-field__label">Period</span>
            <select
              className="life-input"
              onChange={(event) => setPeriod(event.target.value)}
              value={period}
            >
              <option value="current_month">Current month to date</option>
              <option value="previous_month">Previous month</option>
              <option value="last_3_months">Last 3 months</option>
              <option value="last_6_months">Last 6 months</option>
              <option value="last_12_months">Last 12 months</option>
              <option value="year_to_date">Year to date</option>
            </select>
          </label>
        )}
      </header>

      <nav aria-label="Financial analysis sections" className="life-finance-analytics__tabs">
        {[
          ["overview", "Overview"],
          ["expenses", "Expenses"],
          ["forecast", "Forecast"],
          ["scenarios", "Scenarios"],
          ["insights", "Insights"],
          ["reports", "Reports"],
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

      {loading && <p className="life-notice" role="status">Loading analytics…</p>}
      {error && <p className="life-finance__notice life-finance__notice--error" role="alert">{error}</p>}

      {section === "overview" && !loading && summary && (
        <div className="life-finance-analytics__content">
          <p className="life-finance-analytics__disclaimer">
            Actuals come from the canonical ledger. Transfers, operating surplus, and changes in liquidity are distinct measures.
          </p>
          <div className="life-finance-analytics__kpis">
            {summary.kpis.map((kpi) => {
              const statusLabel = kpi.status.replaceAll("_", " ");
              return (
                <article className="life-finance-analytics__kpi" key={kpi.id}>
                  <MetricCard
                    label={`${kpi.name}${kpi.unit && !["percent", "months"].includes(kpi.unit) ? ` · ${kpi.unit}` : ""}`}
                    module="finance"
                    value={formatValue(kpi.value, kpi.unit, locale)}
                  />
                  <small>{statusLabel}</small>
                  {kpi.warnings.map((warning) => (
                    <small key={warning}>{warning}</small>
                  ))}
                </article>
              );
            })}
          </div>
          <section className="life-finance-panel">
            <h3>Monthly trend</h3>
            {summary.trends.length ? (
              <AnalyticsTable
                columns={[
                  ["month", "Month"],
                  ["currency", "Currency"],
                  ["incomeMinor", "Income (minor units)"],
                  ["expenseMinor", "Expenses (minor units)"],
                  ["operatingSurplusMinor", "Operating surplus (minor units)"],
                  ["cashflowMinor", "Cash flow (minor units)"],
                ]}
                empty="No recorded transactions in this period."
                rows={summary.trends}
              />
            ) : (
              <p className="life-finance__empty">No recorded transactions in this period.</p>
            )}
          </section>
          {summary.definitions && (
            <ul className="life-finance-analytics__definitions">
              {Object.entries(summary.definitions).map(([key, value]) => (
                <li key={key}><strong>{key}:</strong> {value}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {section === "expenses" && !loading && summary && (
        <div className="life-finance-analytics__content">
          <p className="life-finance-analytics__disclaimer">
            Unclassified bank movements are omitted from expense categories. Different currencies are not combined.
          </p>
          {categories.length ? (
            <div className="life-finance-analytics__category-list">
            {categories
              .slice()
              .sort((left, right) =>
                left.currency.localeCompare(right.currency) ||
                Math.abs(right.amountMinor) - Math.abs(left.amountMinor),
              )
              .map((category, index) => {
                const max = categories.reduce(
                  (largest, entry) =>
                    entry.currency === category.currency
                      ? Math.max(largest, Math.abs(entry.amountMinor))
                      : largest,
                  1,
                );
                  return (
                    <article
                      className="life-finance-panel life-finance-analytics__category"
                      key={`${category.currency}-${category.categoryId}-${index}`}
                    >
                      <div>
                        <strong>{category.name}</strong>
                        <span>{formatFinanceMoney(category.amountMinor, category.currency, locale)}</span>
                      </div>
                      <progress
                        aria-label={`${category.name} spending`}
                        max="100"
                        value={Math.round(Math.abs(category.amountMinor) * 100 / max)}
                      />
                    </article>
                  );
                })}
            </div>
          ) : (
            <p className="life-finance__empty">No categorized expenses in this period.</p>
          )}
          <AnalyticsTable
            columns={[
              ["month", "Month"],
              ["currency", "Currency"],
              ["expenseMinor", "Expenses (minor units)"],
            ]}
            empty="No monthly expense data is available."
            rows={summary.trends}
          />
        </div>
      )}

      {section === "forecast" && (
        <div className="life-finance-analytics__content">
          <p className="life-finance-analytics__disclaimer">
            Every value is an explicit assumption, not a balance read from your workspace. Contributions occur at month end; forecasts do not modify Finance records.
          </p>
          <label className="life-field life-finance-analytics__currency">
            <span className="life-field__label">Scenario currency</span>
            <select
              className="life-input"
              onChange={(event) => setCurrency(event.target.value)}
              value={currency}
            >
              {[...new Set(["EUR", ...currencyOptions])].map((code) => (
                <option key={code} value={code}>{code}</option>
              ))}
            </select>
          </label>
          <form
            className="life-finance-panel life-finance-analytics__form"
            onSubmit={runForecast}
          >
            <AssumptionFields
              id="forecast"
              onChange={(key, value) =>
                setForecastValues((current) => ({ ...current, [key]: value }))
              }
              values={forecastValues}
            />
            <button className="life-button" type="submit">Calculate forecast</button>
          </form>
          {forecastResult && (
            <section aria-label="Forecast results" className="life-finance-panel">
              <p role="note">{forecastResult.warning}</p>
              <ProjectionChart
                currency={forecastResult.currency}
                locale={locale}
                series={forecastResult.series}
              />
              <AnalyticsTable
                columns={[
                  ["month", "Month"],
                  ["cashMinor", "Cash (minor units)"],
                  ["investmentValueMinor", "Investments (minor units)"],
                  ["debtMinor", "Debt (minor units)"],
                  ["nominalNetWorthMinor", "Nominal net worth (minor units)"],
                  ["realNetWorthMinor", "Real net worth (minor units)"],
                ]}
                empty="No forecast data."
                rows={forecastResult.series}
              />
            </section>
          )}
        </div>
      )}

      {section === "scenarios" && (
        <div className="life-finance-analytics__content">
          <p className="life-finance-analytics__disclaimer">
            Base, prudent, and custom are labels only. No return or inflation assumption is generated for you; each enabled scenario is editable and hypothetical.
          </p>
          <label className="life-field life-finance-analytics__currency">
            <span className="life-field__label">Scenario currency</span>
            <select
              className="life-input"
              onChange={(event) => setCurrency(event.target.value)}
              value={currency}
            >
              {[...new Set(["EUR", ...currencyOptions])].map((code) => (
                <option key={code} value={code}>{code}</option>
              ))}
            </select>
          </label>
          <form
            className="life-finance-analytics__content"
            onSubmit={runScenarios}
          >
            {scenarioValues.map((scenario, index) => (
              <fieldset className="life-finance-panel life-finance-analytics__form" key={scenario.id}>
                <legend>{scenario.id[0].toUpperCase() + scenario.id.slice(1)} assumptions</legend>
                <AssumptionFields
                  id={`scenario-${scenario.id}`}
                  onChange={(key, value) => updateScenario(index, key, value)}
                  values={scenario.assumptions}
                />
                {scenarioValues.length > 1 && (
                  <button
                    className="life-button life-button--secondary"
                    onClick={() => {
                      setScenarioValues((current) =>
                        current.filter((entry) => entry.id !== scenario.id),
                      );
                      setScenarioResults([]);
                    }}
                    type="button"
                  >
                    Remove {scenario.id}
                  </button>
                )}
              </fieldset>
            ))}
            <div className="life-finance-analytics__actions">
              {["base", "prudent", "custom"]
                .filter((id) => !scenarioValues.some((scenario) => scenario.id === id))
                .map((id) => (
                <button
                  className="life-button life-button--secondary"
                  key={id}
                  onClick={() => addScenario(id)}
                  type="button"
                >
                  Add {id} scenario
                </button>
              ))}
              <button className="life-button" type="submit">
                Compare scenarios
              </button>
            <button
              className="life-button life-button--secondary"
              onClick={() => {
                setScenarioValues((current) =>
                  current.map(({ id }) => ({ id, assumptions: emptyAssumptions() })),
                );
                setScenarioResults([]);
                setScenarioError("");
              }}
              type="button"
            >
              Reset assumptions
            </button>
            </div>
          </form>
          {scenarioError && <p className="life-finance__notice life-finance__notice--error" role="alert">{scenarioError}</p>}
          {scenarioResults.length > 0 && (
            <div className="life-finance-analytics__scenario-results">
              {scenarioResults.map(({ id, currency: resultCurrency, projection }) => (
                <section className="life-finance-panel" key={id}>
                  <h3>{id[0].toUpperCase() + id.slice(1)}</h3>
                  <p>{projection.warning}</p>
                  <ProjectionChart
                    currency={resultCurrency}
                    locale={locale}
                    series={projection.series}
                  />
                  <strong>
                    Final nominal value:{" "}
                    {formatFinanceMoney(
                      projection.final.nominalNetWorthMinor,
                      resultCurrency,
                      locale,
                    )}
                  </strong>
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {section === "insights" && !loading && insights && (
        <div className="life-finance-analytics__content">
          {insights.limitations.map((limitation) => (
            <p className="life-finance-analytics__disclaimer" key={limitation}>{limitation}</p>
          ))}
          {insights.insights.length ? (
            <div className="life-finance-analytics__insights">
              {insights.insights.map((insight) => (
                <article className="life-finance-panel" key={insight.id}>
                  <p className="life-eyebrow">{insight.severity} · {insight.type}</p>
                  <h3>{insight.explanation}</h3>
                  <p>Rule: {insight.rule}</p>
                  {insight.suggestedAction && <p>{insight.suggestedAction}</p>}
                </article>
              ))}
            </div>
          ) : (
            <p className="life-finance__empty">No rule thresholds were met with the available data.</p>
          )}
        </div>
      )}

      {section === "reports" && (
        <div className="life-finance-analytics__content">
          <div className="life-finance-analytics__report-controls">
            <label className="life-field">
              <span className="life-field__label">Report</span>
              <select
                className="life-input"
                onChange={(event) => setReportType(event.target.value)}
                value={reportType}
              >
                <option value="monthly">Monthly</option>
                <option value="annual">Annual</option>
                <option value="net-worth">Net worth</option>
                <option value="investments">Investments</option>
              </select>
            </label>
            <button
              className="life-button"
              disabled={reportLoading}
              onClick={loadReport}
              type="button"
            >
              {reportLoading ? "Loading…" : "Load report"}
            </button>
            <button
              className="life-button life-button--secondary"
              onClick={exportReport}
              type="button"
            >
              Export CSV
            </button>
          </div>
          {reportError && <p className="life-finance__notice life-finance__notice--error" role="alert">{reportError}</p>}
          {report?.warnings.map((warning) => (
            <p className="life-finance-analytics__disclaimer" key={warning}>{warning}</p>
          ))}
          {report && (
            <AnalyticsTable
              columns={reportColumns}
              empty="No report rows are available."
              rows={report.rows}
            />
          )}
          {report?.categories?.length > 0 && (
            <section className="life-finance-panel">
              <h3>Recorded spending by category</h3>
              <AnalyticsTable
                columns={[
                  ["period", "Period"],
                  ["currency", "Currency"],
                  ["name", "Category"],
                  ["amountMinor", "Amount (minor units)"],
                ]}
                empty="No categorized spending is available."
                rows={report.categories}
              />
            </section>
          )}
        </div>
      )}
    </section>
  );
};

FinanceAnalyticsPanel.propTypes = {
  tenantId: PropTypes.string.isRequired,
};

export default FinanceAnalyticsPanel;
