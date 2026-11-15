import React from "react";

export const ResponsiveGrid = ({
  children,
  minItemWidth = "340px",
  gap = "16px",
  className = "",
  style,
}) => (
  <div
    className={["life-responsive-grid", className].filter(Boolean).join(" ")}
    style={{
      "--life-grid-min-width": minItemWidth,
      "--life-grid-gap": gap,
      ...style,
    }}
  >
    {children}
  </div>
);

export const Stack = ({
  children,
  gap = "16px",
  responsive = false,
  className = "",
  style,
  ...props
}) => (
  <div
    className={[
      "life-stack",
      responsive && "life-stack--responsive",
      className,
    ]
      .filter(Boolean)
      .join(" ")}
    style={{ "--life-stack-gap": gap, ...style }}
    {...props}
  >
    {children}
  </div>
);
