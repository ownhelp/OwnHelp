/**
 * A plain data table for the analytics page. The first column is left-aligned text; the rest are
 * right-aligned figures. Below md each row becomes a card (first cell as its title, then one
 * "column: value" line each), so nothing scrolls sideways on a phone.
 */

import React from "react";

/** Props: caption (for screen readers), columns (heading strings), rows ([{ key, cells[] }]). */
export default function DataTable({ caption, columns, rows }) {
    return (
        <>
        <ul aria-label={caption} className="md:hidden space-y-2">
            {rows.map((row) => (
                <li key={row.key} className="rounded border border-zinc-800 bg-zinc-950 p-3 space-y-1.5">
                    <p className="break-all font-mono text-xs font-semibold text-zinc-100">{row.cells[0]}</p>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                        {row.cells.slice(1).map((cell, index) => (
                            <div key={columns[index + 1]} className="flex justify-between gap-2 min-w-0">
                                <dt className="text-zinc-500">{columns[index + 1]}</dt>
                                <dd className="font-mono tabular-nums text-zinc-200">{cell}</dd>
                            </div>
                        ))}
                    </dl>
                </li>
            ))}
        </ul>
        <div className="hidden md:block overflow-x-auto">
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
        </>
    );
}
