import { widgetDataPropType } from "./propTypes.js";

const stateMessages = {
  loading: "Loading…",
  empty: "Nothing to show yet.",
  unavailable: "This data source is not available yet.",
  error: "This information could not be loaded.",
};

export const WidgetDataState = ({ data }) => {
  if (!data || !stateMessages[data.status]) {
    throw new TypeError("Overview widget received an invalid data state");
  }

  return (
    <p
      className={`life-overview-state life-overview-state--${data.status}`}
      role={data.status === "error" ? "alert" : "status"}
    >
      {data.message || stateMessages[data.status]}
    </p>
  );
};

WidgetDataState.propTypes = {
  data: widgetDataPropType.isRequired,
};
