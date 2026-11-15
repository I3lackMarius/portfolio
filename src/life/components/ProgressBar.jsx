import React from "react";

export const ProgressBar = ({
  value,
  label,
  showValue = false,
  className = "",
}) => {
  if (!Number.isFinite(value)) {
    throw new TypeError("Life2.0 progress value must be a finite number");
  }
  if (!label) {
    throw new TypeError("Life2.0 progress bars require an accessible label");
  }

  const progress = Math.min(100, Math.max(0, value));

  return (
    <div className={["life-progress", className].filter(Boolean).join(" ")}>
      <div
        aria-label={label}
        aria-valuemax="100"
        aria-valuemin="0"
        aria-valuenow={progress}
        className="life-progress__track"
        role="progressbar"
      >
        <span
          className="life-progress__value"
          style={{ width: `${progress}%` }}
        />
      </div>
      {showValue && (
        <span className="life-progress__label">{Math.round(progress)}%</span>
      )}
    </div>
  );
};
