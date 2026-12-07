"use client";

/**
 * The draggable divider on the right edge of a table header cell (wide screens only). Drag with the
 * mouse, or focus it and use the left and right arrow keys; double-click restores the defaults.
 * The header cell must be `relative`.
 */

import React, { useRef } from "react";

/** Props: label (column name); onResize (percent moved since the last call); onReset. */
export default function ColumnResizeHandle({ label, onResize, onReset }) {
    const drag = useRef(null);

    const end = () => {
        drag.current = null;
    };

    return (
        <span
            role="separator"
            aria-orientation="vertical"
            aria-label={`Resize the ${label} column`}
            tabIndex={0}
            onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { x: event.clientX, table: event.currentTarget.closest("table").offsetWidth };
            }}
            onPointerMove={(event) => {
                if (!drag.current) return;
                onResize(((event.clientX - drag.current.x) / drag.current.table) * 100);
                drag.current.x = event.clientX;
            }}
            onPointerUp={end}
            onPointerCancel={end}
            onKeyDown={(event) => {
                if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                event.preventDefault();
                onResize(event.key === "ArrowLeft" ? -1 : 1);
            }}
            onDoubleClick={onReset}
            title="Drag to resize. Double-click to reset."
            className="group hidden xl:flex absolute inset-y-0 right-0 w-2.5 cursor-col-resize touch-none justify-center select-none focus:outline-none"
        >
            <span className="my-1.5 w-px bg-zinc-700 group-hover:bg-zinc-300 group-focus-visible:bg-zinc-100" />
        </span>
    );
}
