/** A wax seal with a tick. The same mark is the site icon, in src/app/icon.svg. */
export function Mark() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className="mark">
      <path d="M32 1c7 0 9 4 15 6s10 6 11 13 5 9 4 15-5 9-8 14-8 11-15 12-10 1-16-1-12-5-15-11-6-10-6-17 4-10 7-16S23 1 32 1z" fill="#d8321a" />
      <circle cx="32" cy="32" r="20" fill="none" stroke="#a81c08" strokeWidth="2.5" />
      <path d="M22 33l7 7 14-16" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo() {
  return <><Mark /><span>Sealpad</span></>;
}
