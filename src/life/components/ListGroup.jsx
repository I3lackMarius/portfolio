import React from "react";

export const ListGroup = ({
  items,
  className = "",
  renderItem,
  emptyMessage = "No items to display.",
}) => (
  <ul className={["life-list", className].filter(Boolean).join(" ")}>
    {items.length ? (
      items.map((item, index) => (
        <li className="life-list__item" key={item.id ?? item.title ?? index}>
          {renderItem ? (
            renderItem(item)
          ) : (
            <>
              <span className="life-list__main">
                <span className="life-list__title">{item.title}</span>
                {item.description && (
                  <span className="life-list__description">
                    {item.description}
                  </span>
                )}
              </span>
              {item.trailing && (
                <span className="life-list__trailing">{item.trailing}</span>
              )}
            </>
          )}
        </li>
      ))
    ) : (
      <li className="life-list__empty">{emptyMessage}</li>
    )}
  </ul>
);
