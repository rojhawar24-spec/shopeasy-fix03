/**
 * Taxi version of the supplied Depot order animation by Code and Chill.
 * The existing POST form owns the button, totals and submission lock. This
 * decorative scene never places an order or decides whether it succeeded.
 */
function Wheel({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 41)`}>
      <circle r="10" fill="#121316" stroke="#48474a" strokeWidth="1.5" />
      <circle r="6" fill="#dddcd5" />
      <path className="taxi-spokes" d="M0 -5V5M-4.33 -2.5L4.33 2.5M-4.33 2.5L4.33 -2.5"
        stroke="#48484b" strokeWidth="2" />
      <circle r="2" fill="#fff9ed" />
    </g>
  )
}

export default function DepotOrderButton() {
  return (
    <span className="taxi-scene" aria-hidden="true" dir="ltr">
      <span className="taxi-lane">
      <span className="taxi-road" />
      <svg className="taxi-car" viewBox="0 0 124 56" width="124" height="56" fill="none" focusable="false">
        <ellipse cx="62" cy="50.5" rx="60" ry="3.5" fill="#070609" opacity=".55" />
        <path className="taxi-speed" d="M-25 26H-5M-42 33H-11M-22 40H-6" stroke="#fff4d8" strokeWidth="2" strokeLinecap="round" />
        <g className="taxi-body">
          <g className="taxi-parcel">
            <rect x="5" y="6" width="17" height="16" rx="2" fill="#d78a42" stroke="#ffe0ad" />
            <path d="M11 6h5v7l-2.5-1.6L11 13z" fill="#ffedc5" />
          </g>
          <path d="M45 10l2-7h17l2 7" fill="#fff4df" stroke="#fff1bc" strokeWidth="1.4" />
          <path d="M50 6.5h11" stroke="#23232a" strokeDasharray="2 1" strokeWidth="2.5" />
          <path d="M4 40V26q0-3 5-4l14-2L36 10q3-2 8-2h27q6 0 10 3l15 12 17 2q7 1 7 9v7H4Z" fill="var(--cab-paint, #ead3b6)" />
          <path d="M3 36h118v6H3z" fill="var(--brand-highlight, #d8b68a)" />
          <path d="M6 24l16-2 16-11q2-1 6-1h28q4 0 8 3l13 10" stroke="#fff4df" strokeWidth="2" />
          <path d="M29 22l11-9q1-1 4-1h10v10zm29 0V12h13q4 0 7 2l10 9Z" fill="var(--cab-glass, #19362d)" />
          <path d="M44 13h8L43 21h-8zm20 0h8l-9 8h-4v-3z" fill="#769187" />
          <path d="M57 25v14M84 26v12M35 26v12" stroke="#927450" strokeWidth=".8" />
          <path d="M39 26h5m17 0h5" stroke="#483012" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M36 30h48m-45 3h45" stroke="#203d34" strokeWidth="3" strokeDasharray="3 3" />
          <path d="M3 27h6v6H3z" fill="#b65645" />
          <path d="M112 28h6l2 6h-6z" fill="#fff8d5" />
          <path d="M2 40h8m104 0h8" stroke="#f8e9c2" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M11 42a12 12 0 0 1 24 0m50 0a12 12 0 0 1 24 0" fill="#252127" />
          <path className="taxi-light" d="M120 29l49-10v26l-49-12z" fill="#fff2b0" />
        </g>
        <Wheel x={23} /><Wheel x={97} />
      </svg>
      </span>
    </span>
  )
}
