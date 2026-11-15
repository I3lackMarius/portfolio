import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { ListGroup, WidgetCard } from "../../components/index.js";
import { formatDateKey } from "../data/dates.js";
import { formatMoney } from "../data/formatMoney.js";
import { WidgetDataState } from "../WidgetDataState.jsx";
import { widgetDataPropType } from "../propTypes.js";

const formatTransactionAmount = (transaction, locale) => {
  const absoluteAmount = Math.abs(transaction.amountMinor);
  const amount = formatMoney(
    { amountMinor: absoluteAmount, currency: transaction.currency },
    locale,
  );
  return `${transaction.direction === "income" ? "+" : "−"}${amount}`;
};

export const LatestTransactionsWidget = ({
  data,
  destination = "/private/modules/finance",
  isPreview = false,
  title = "Latest Transactions",
}) => {
  const transactions = data.status === "ready" ? data.transactions || [] : [];

  return (
    <WidgetCard
      className="life-overview-widget life-overview-widget--latest-transactions"
      module="finance"
      title={title}
    >
      {data.status !== "ready" ? (
        <WidgetDataState data={data} />
      ) : transactions.length === 0 ? (
        <WidgetDataState
          data={{ status: "empty", message: "No transactions are available." }}
        />
      ) : (
        <>
          <ListGroup
            className="life-overview-transactions"
            items={transactions}
            renderItem={(transaction) => (
              <>
                <span className="life-overview-transaction__details">
                  <strong>{transaction.description}</strong>
                  <small>
                    {transaction.category
                      ? `${transaction.category} · `
                      : ""}
                    {formatDateKey(
                      transaction.date,
                      data.locale || "it-IT",
                    )}
                  </small>
                </span>
                <span
                  className={`life-overview-transaction__amount life-overview-transaction__amount--${transaction.direction}`}
                >
                  {formatTransactionAmount(
                    transaction,
                    data.locale || "it-IT",
                  )}
                </span>
              </>
            )}
          />
          {isPreview && (
            <p className="life-overview-preview-note">Synthetic preview</p>
          )}
          <Link
            className="life-link life-overview-widget__link"
            to={destination}
          >
            View transactions
          </Link>
        </>
      )}
    </WidgetCard>
  );
};

LatestTransactionsWidget.propTypes = {
  data: widgetDataPropType.isRequired,
  destination: PropTypes.string,
  isPreview: PropTypes.bool,
  title: PropTypes.string,
};
