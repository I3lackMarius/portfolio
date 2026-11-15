import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { WidgetCard } from "../../components/index.js";
import { formatMoney } from "../data/formatMoney.js";
import { formatFinanceMoney } from "../../finance/financeFormatting.js";
import { WidgetDataState } from "../WidgetDataState.jsx";
import { widgetDataPropType } from "../propTypes.js";

export const FinanceBalanceWidget = ({
  data,
  destination = "/private/modules/finance",
  isPreview = false,
  title = "Bank Card",
}) => (
  <WidgetCard
    className="life-overview-widget life-overview-widget--finance-balance"
    module="finance"
    title={title}
  >
    {data.status !== "ready" ? (
      <WidgetDataState data={data} />
    ) : data.balances ? (
      <Link
        aria-label="Open Finance balance"
        className="life-overview-bankcard"
        to={destination}
      >
        <span aria-hidden="true" className="life-overview-bankcard__chip" />
        <span className="life-overview-bankcard__account">
          {data.accountLabel || "Account balance"}
        </span>
        <span className="life-overview-bankcard__balances">
          {data.balances.map((balance) => (
            <strong
              className="life-overview-bankcard__balance"
              key={balance.currency}
            >
              {balance.amountMinor === undefined
                ? `— ${balance.currency}`
                : formatFinanceMoney(
                    balance.amountMinor,
                    balance.currency,
                    data.locale,
                  )}
              {balance.status === "partial" ? " · partial" : ""}
            </strong>
          ))}
        </span>
        {isPreview && (
          <span className="life-overview-preview-note">Synthetic preview</span>
        )}
      </Link>
    ) : (
      <Link
        aria-label="Open Finance balance"
        className="life-overview-bankcard"
        to={destination}
      >
        <span aria-hidden="true" className="life-overview-bankcard__chip" />
        <span className="life-overview-bankcard__account">
          {data.accountLabel || "Account balance"}
        </span>
        <strong className="life-overview-bankcard__balance">
          {formatMoney(data.money, data.locale)}
        </strong>
        {isPreview && (
          <span className="life-overview-preview-note">Synthetic preview</span>
        )}
      </Link>
    )}
  </WidgetCard>
);

FinanceBalanceWidget.propTypes = {
  data: widgetDataPropType.isRequired,
  destination: PropTypes.string,
  isPreview: PropTypes.bool,
  title: PropTypes.string,
};
