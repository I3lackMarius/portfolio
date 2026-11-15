import React from "react";
import { ModuleTheme } from "./ModuleTheme.jsx";

const trendClasses = {
  positive: "life-metric__trend--positive",
  negative: "life-metric__trend--negative",
  neutral: "life-metric__trend--neutral",
};

export const MetricCard = ({
  label,
  value,
  delta,
  trend = "neutral",
  module = "overview",
  className = "",
}) => {
  const trendClass = trendClasses[trend];
  if (!trendClass) {
    throw new RangeError(`Unknown Life2.0 metric trend: ${trend}`);
  }

  return (
    <ModuleTheme
      as="article"
      className={["life-metric", className].filter(Boolean).join(" ")}
      module={module}
    >
      <p className="life-metric__label">{label}</p>
      <p className="life-metric__value">{value}</p>
      {delta && (
        <p className={["life-metric__trend", trendClass].join(" ")}>
          {delta}
        </p>
      )}
    </ModuleTheme>
  );
};
