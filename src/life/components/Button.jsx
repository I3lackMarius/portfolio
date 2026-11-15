import React from "react";

const variants = {
  primary: "life-button--primary",
  secondary: "life-button--secondary",
  ghost: "life-button--ghost",
};

export const Button = ({
  variant = "primary",
  className = "",
  type = "button",
  ...props
}) => {
  const variantClass = variants[variant];
  if (!variantClass) {
    throw new RangeError(`Unknown Life2.0 button variant: ${variant}`);
  }

  return (
    <button
      className={["life-button", variantClass, className]
        .filter(Boolean)
        .join(" ")}
      data-variant={variant}
      type={type}
      {...props}
    />
  );
};
