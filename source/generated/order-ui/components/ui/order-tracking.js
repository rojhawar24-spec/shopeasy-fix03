import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { BadgeCheck, Ban, Clock3 } from 'lucide-react';
function EventTime({ event }) {
    if (!event.timestamp)
        return null;
    if (!event.dateTime || !event.isCompleted)
        return _jsx("small", { children: event.timestamp });
    return _jsx("time", { dateTime: event.dateTime, children: event.timestamp });
}
// The order service supplies the chronological record and any remaining stages.
export function OrderTracking({ events }) {
    const latest = events.findLast(event => event.isCompleted);
    const rows = [];
    for (const event of events) {
        const active = event === latest;
        const stage = event.isCompleted ? { 'data-stage': event.state } : { 'data-upcoming': event.state };
        const Symbol = !event.isCompleted ? Clock3 : event.state === 'cancelled' ? Ban : BadgeCheck;
        rows.push(_jsxs("li", { className: "parcel-step", ...stage, "aria-current": active ? 'step' : undefined, children: [_jsx(Symbol, { "aria-hidden": "true", className: "parcel-icon", size: 22 }), _jsxs("div", { className: "parcel-info", children: [event.isCompleted ? _jsx("strong", { children: event.name }) : _jsx("span", { children: event.name }), _jsx(EventTime, { event: event }), event.hint && _jsx("small", { children: event.hint }), active && event.note && _jsx("p", { children: event.note })] })] }, rows.length));
    }
    return _jsx("ol", { className: "parcel-timeline es:grid", role: "list", children: rows });
}
