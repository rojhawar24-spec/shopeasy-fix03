"use client"

import * as React from "react"
import { CheckCircle2, Circle, CircleX } from "lucide-react"
import { cn } from "../../lib/utils.js"

export interface OrderTrackingProps extends React.HTMLAttributes<HTMLDivElement> {
  steps: {
    name: string
    timestamp: string
    isCompleted: boolean
    state?: string
    dateTime?: string
    note?: string
    hint?: string
  }[]
  emptyMessage?: string
}

const OrderTracking = React.forwardRef<HTMLDivElement, OrderTrackingProps>(
  ({ steps = [], className, emptyMessage = "This order has no tracking information.", ...props }, ref) => {
    const current = steps.findLastIndex(step => step.isCompleted)
    return (
      <div ref={ref} className={cn("es:w-full es:max-w-[28rem]", className)} {...props}>
        {steps.length ? (
          <ol>
            {steps.map((step, index) => {
              const Icon = step.state === "cancelled" ? CircleX : step.isCompleted ? CheckCircle2 : Circle
              const isCurrent = current === index
              return (
                <li key={index} className={cn("parcel-step es:flex", step.isCompleted ? "is-recorded" : "is-next")}
                    data-stage={step.isCompleted ? step.state : undefined}
                    data-upcoming={!step.isCompleted ? step.state : undefined}
                    aria-current={isCurrent ? "step" : undefined}>
                  <span className="es:flex es:flex-col es:items-center es:shrink-0" aria-hidden="true">
                    <Icon className={cn("parcel-icon es:size-[24px] es:shrink-0",
                      step.isCompleted ? "es:text-primary" : "es:text-muted-foreground")} />
                    {index < steps.length - 1 && (
                      <span className={cn("es:w-[1.5px] es:grow", steps[index + 1].isCompleted
                        ? "es:bg-primary" : "es:bg-muted-foreground es:opacity-30")} />
                    )}
                  </span>
                  <div className={cn("parcel-info es:ms-[12px]", index < steps.length - 1 && "es:pb-[20px]")}>
                    {step.isCompleted ? <strong>{step.name}</strong> : <span>{step.name}</span>}
                    {step.hint && <small>{step.hint}</small>}
                    {step.timestamp && (step.dateTime
                      ? <time dateTime={step.dateTime}>{step.timestamp}</time>
                      : <small>{step.timestamp}</small>)}
                    {isCurrent && step.note && <p>{step.note}</p>}
                  </div>
                </li>
              )
            })}
          </ol>
        ) : <p>{emptyMessage}</p>}
      </div>
    )
  }
)
OrderTracking.displayName = "OrderTracking"

export { OrderTracking }
