// A small front-facing cab. Only the native checkout form changes its state.
export default function DispatchMark() {
  return <svg className="dispatch-mark" viewBox="0 0 80 64" aria-hidden="true" focusable="false">
    <g fill="var(--cab-glass)" stroke="currentColor" strokeWidth="2">
      <rect x="14" y="46" width="11" height="14" rx="4"/>
      <rect x="55" y="46" width="11" height="14" rx="4"/>
      <path d="M29 15V8Q29 5 32 5H48Q51 5 51 8V15Z" fill="var(--cab-paint)"/>
      <path d="M11 49V35L17 19Q19 13 25 13H55Q61 13 63 19L69 35V49Q69 53 65 53H15Q11 53 11 49Z" fill="var(--cab-paint)"/>
    </g>
    <path d="M20 31L24 19H56L60 31Z M32 41H48V47H32Z M35 8H45V11H35Z" fill="var(--cab-glass)"/>
    <path d="M20 40H25 M55 40H60" stroke="white" strokeWidth="6" strokeLinecap="round"/>
    <path className="dispatch-streets" d="M10 40L1 64M70 40L79 64" stroke="currentColor" strokeWidth="3" strokeDasharray="9 6"/>
  </svg>
}
