import React from "react";
import { ModuleTheme } from "./ModuleTheme.jsx";

export const WidgetCard = ({
  title,
  description,
  action,
  module = "overview",
  children,
  className = "",
}) => (
  <ModuleTheme
    as="article"
    className={["life-widget", className].filter(Boolean).join(" ")}
    module={module}
  >
    {(title || description || action) && (
      <header className="life-widget__header">
        <div className="life-widget__heading">
          {title && <h2 className="life-widget__title">{title}</h2>}
          {description && (
            <p className="life-widget__description">{description}</p>
          )}
        </div>
        {action && <div className="life-widget__action">{action}</div>}
      </header>
    )}
    <div className="life-widget__content">{children}</div>
  </ModuleTheme>
);
