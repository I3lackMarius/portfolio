import React from "react";

const statuses = new Set(["success", "warning", "danger", "info", "neutral"]);

export const StatusBadge = ({
  status = "neutral",
  children,
  className = "",
  ...props
}) => {
  if (!statuses.has(status)) {
    throw new RangeError(`Unknown Life2.0 status badge: ${status}`);
  }

  return (
    <span
      className={["life-status-badge", `life-status-badge--${status}`, className]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </span>
  );
};
