/** The seal and its ball. The same mark is the site icon, in src/app/icon.svg. */
export function Mark() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className="mark">
      <rect width="64" height="64" rx="32" fill="var(--shallow)" />
      <circle cx="45" cy="14" r="8" fill="var(--coral)" />
      <path
        d="M39.6 24.4c2 .5 3.2 2.300 2.600 4.300-.5 1.700-1.800 2.500-3.200 3.200.9 7.700 4.800 12.600 10.400 17.300 1.700 1.400.9 3.800-1.300 3.800H16.800c-3.300 0-5.600-1.500-6.900-4.100-.9-1.800-2.700-2.900-4.400-3.600-1.300-.6-1-2.400.4-2.600 2.200-.3 4.700-.1 6.800 1 6.500-1.600 9.300-6.700 10.200-12.400.9-6.200 5.200-10.300 10.700-10 2.300.1 4.300 1.300 6 3.100Z"
        fill="var(--abyss)"
      />
      <circle cx="33.500" cy="27.500" r="1.900" fill="var(--foam)" />
    </svg>
  );
}

export function Logo() {
  return <><Mark /><span>Sealpad</span></>;
}
