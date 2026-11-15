import PropTypes from "prop-types";

export const overviewModulePropType = PropTypes.arrayOf(
  PropTypes.shape({
    key: PropTypes.string.isRequired,
    entitled: PropTypes.bool.isRequired,
    implemented: PropTypes.bool,
    available: PropTypes.bool,
  }),
);

export const widgetDataPropType = PropTypes.shape({
  status: PropTypes.oneOf([
    "loading",
    "ready",
    "empty",
    "unavailable",
    "error",
  ]).isRequired,
  message: PropTypes.string,
});
