/**
 * A plain data table for the analytics page. It scrolls sideways inside its card on narrow screens.
 * The first column is left-aligned text; the rest are right-aligned figures.
 */

import React from "react";

/** Props: caption (for screen readers), columns (heading strings), rows ([{ key, cells[] }]). */
export default function DataTable({ caption, columns, rows }) {
    return (
        <div className="overflow-x-auto">
            <table className="w-full text-xs">
                <caption className="sr-only">{caption}</caption>
                <thead>
                    <tr className="border-b border-zinc-700 text-zinc-400">
                        {columns.map((column, index) => (
                            <th
                                key={column}
                                scope="col"
                                className={`whitespace-nowrap px-2 py-2 font-medium ${index ? "text-right" : "text-left"}`}
                            >
                                {column}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody className="font-mono tabular-nums text-zinc-200">
                    {rows.map((row) => (
                        <tr key={row.key} className="border-b border-zinc-800/70 hover:bg-zinc-900/60">
                            {row.cells.map((cell, index) => (
                                <td
                                    key={columns[index]}
                                    className={`px-2 py-1.5 ${index ? "text-right whitespace-nowrap" : "text-left break-all"}`}
                                >
                                    {cell}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
