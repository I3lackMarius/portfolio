import React, { useId } from "react";

const FieldMessage = ({ id, error, helperText }) => {
  if (error) {
    return (
      <span className="life-field__message life-field__message--error" id={id}>
        {error}
      </span>
    );
  }

  if (helperText) {
    return (
      <span className="life-field__message" id={id}>
        {helperText}
      </span>
    );
  }

  return null;
};

export const TextField = ({
  label,
  id,
  helperText,
  error,
  className = "",
  type = "text",
  ...props
}) => {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const messageId = `${fieldId}-message`;
  const message = error || helperText;

  return (
    <label className={["life-field", className].filter(Boolean).join(" ")}>
      <span className="life-field__label">{label}</span>
      <input
        aria-describedby={message ? messageId : undefined}
        aria-invalid={error ? "true" : undefined}
        className="life-input"
        id={fieldId}
        type={type}
        {...props}
      />
      <FieldMessage error={error} helperText={helperText} id={messageId} />
    </label>
  );
};

export const SelectField = ({
  label,
  id,
  helperText,
  error,
  options,
  className = "",
  ...props
}) => {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const messageId = `${fieldId}-message`;
  const message = error || helperText;

  return (
    <label className={["life-field", className].filter(Boolean).join(" ")}>
      <span className="life-field__label">{label}</span>
      <select
        aria-describedby={message ? messageId : undefined}
        aria-invalid={error ? "true" : undefined}
        className="life-input"
        id={fieldId}
        {...props}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <FieldMessage error={error} helperText={helperText} id={messageId} />
    </label>
  );
};
