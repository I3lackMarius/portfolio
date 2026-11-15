import React from "react";
import { getModuleTokens } from "../designTokens.js";

export const ModuleTheme = ({
  module = "overview",
  as: Component = "section",
  className = "",
  style,
  ...props
}) => {
  const tokens = getModuleTokens(module);
  const classes = ["life-module-theme", className].filter(Boolean).join(" ");

  return (
    <Component
      className={classes}
      data-module={module}
      style={{
        "--life-module-accent": tokens.accent,
        "--life-module-soft": tokens.soft,
        ...style,
      }}
      {...props}
    />
  );
};
