"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import * as React from "react";
import { CheckCircle2, Circle, CircleX } from "lucide-react";
import { cn } from "../../lib/utils.js";
const OrderTracking = React.forwardRef(({ steps = [], className, emptyMessage = "This order has no tracking information.", ...props }, ref) => {
    const current = steps.findLastIndex(step => step.isCompleted);
    return (_jsx("div", { ref: ref, className: cn("es:w-full es:max-w-[28rem]", className), ...props, children: steps.length ? (_jsx("ol", { children: steps.map((step, index) => {
                const Icon = step.state === "cancelled" ? CircleX : step.isCompleted ? CheckCircle2 : Circle;
                const isCurrent = current === index;
                return (_jsxs("li", { className: cn("parcel-step es:flex", step.isCompleted ? "is-recorded" : "is-next"), "data-stage": step.isCompleted ? step.state : undefined, "data-upcoming": !step.isCompleted ? step.state : undefined, "aria-current": isCurrent ? "step" : undefined, children: [_jsxs("span", { className: "es:flex es:flex-col es:items-center es:shrink-0", "aria-hidden": "true", children: [_jsx(Icon, { className: cn("parcel-icon es:size-[24px] es:shrink-0", step.isCompleted ? "es:text-primary" : "es:text-muted-foreground") }), index < steps.length - 1 && (_jsx("span", { className: cn("es:w-[1.5px] es:grow", steps[index + 1].isCompleted
                                        ? "es:bg-primary" : "es:bg-muted-foreground es:opacity-30") }))] }), _jsxs("div", { className: cn("parcel-info es:ms-[12px]", index < steps.length - 1 && "es:pb-[20px]"), children: [step.isCompleted ? _jsx("strong", { children: step.name }) : _jsx("span", { children: step.name }), step.hint && _jsx("small", { children: step.hint }), step.timestamp && (step.dateTime
                                    ? _jsx("time", { dateTime: step.dateTime, children: step.timestamp })
                                    : _jsx("small", { children: step.timestamp })), isCurrent && step.note && _jsx("p", { children: step.note })] })] }, index));
            }) })) : _jsx("p", { children: emptyMessage }) }));
});
OrderTracking.displayName = "OrderTracking";
export { OrderTracking };
