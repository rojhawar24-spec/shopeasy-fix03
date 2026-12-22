import { BadgeCheck, Ban, Clock3 } from 'lucide-react'

type Milestone = {
  state?: string
  name: string
  isCompleted: boolean
  timestamp?: string
  dateTime?: string
  note?: string
  hint?: string
}

function EventTime({event}: {event: Milestone}) {
  if (!event.timestamp) return null
  if (!event.dateTime || !event.isCompleted) return <small>{event.timestamp}</small>
  return <time dateTime={event.dateTime}>{event.timestamp}</time>
}

// The order service supplies the chronological record and any remaining stages.
export function OrderTracking({events}: {events: readonly Milestone[]}) {
  const latest = events.findLast(event => event.isCompleted)
  const rows = []
  for (const event of events) {
    const active = event === latest
    const stage = event.isCompleted ? {'data-stage': event.state} : {'data-upcoming': event.state}
    const Symbol = !event.isCompleted ? Clock3 : event.state === 'cancelled' ? Ban : BadgeCheck
    rows.push(
      <li key={rows.length} className="parcel-step" {...stage} aria-current={active ? 'step' : undefined}>
        <Symbol aria-hidden="true" className="parcel-icon" size={22}/>
        <div className="parcel-info">
          {event.isCompleted ? <strong>{event.name}</strong> : <span>{event.name}</span>}
          <EventTime event={event}/>
          {event.hint && <small>{event.hint}</small>}
          {active && event.note && <p>{event.note}</p>}
        </div>
      </li>
    )
  }
  return <ol className="parcel-timeline es:grid" role="list">{rows}</ol>
}
