import React from "react";

export const DataTable = ({
  columns,
  rows,
  caption,
  emptyMessage = "No items to display.",
  rowKey = (row, index) => row.id ?? index,
}) => (
  <div className="life-table-scroll">
    <table className="life-table">
      {caption && <caption>{caption}</caption>}
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column.key} scope="col">
              {column.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length ? (
          rows.map((row, rowIndex) => (
            <tr key={rowKey(row, rowIndex)}>
              {columns.map((column) => (
                <td key={column.key}>
                  {column.render
                    ? column.render(row[column.key], row)
                    : row[column.key]}
                </td>
              ))}
            </tr>
          ))
        ) : (
          <tr>
            <td className="life-table__empty" colSpan={columns.length}>
              {emptyMessage}
            </td>
          </tr>
        )}
      </tbody>
    </table>
  </div>
);
