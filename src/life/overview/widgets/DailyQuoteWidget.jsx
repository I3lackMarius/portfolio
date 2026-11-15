import PropTypes from "prop-types";
import { WidgetCard } from "../../components/index.js";
import { widgetDataPropType } from "../propTypes.js";
import { WidgetDataState } from "../WidgetDataState.jsx";

export const DailyQuoteWidget = ({ data, title = "Today's Quote" }) => (
  <WidgetCard
    className="life-overview-widget life-overview-widget--daily-quote"
    module="overview"
    title={title}
  >
    {data.status === "ready" && typeof data.text === "string" && data.text ? (
      <blockquote>{data.text}</blockquote>
    ) : data.status === "ready" ? (
      <WidgetDataState
        data={{
          status: "error",
          message: "The local quote is not available.",
        }}
      />
    ) : (
      <WidgetDataState data={data} />
    )}
  </WidgetCard>
);

DailyQuoteWidget.propTypes = {
  data: widgetDataPropType.isRequired,
  title: PropTypes.string,
};
