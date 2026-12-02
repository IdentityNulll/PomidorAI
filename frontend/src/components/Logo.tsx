/** A terracotta tomato with olive leaves - the warm & earthy palette. */
export function Logo({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} role="img" aria-label="PomidorAI">
      <circle cx="24" cy="29" r="15" fill="#C9552D" />
      <path d="M24 14c-4.5-5.5-11-6.5-15-5 1 5.5 6 10 15 10.5z" fill="#5A6E31" />
      <path d="M24 14c4.5-5.5 11-6.5 15-5-1 5.5-6 10-15 10.5z" fill="#728A3E" />
      <path d="M23 6h2v9h-2z" fill="#45552A" />
      <ellipse cx="18" cy="25" rx="4" ry="5" fill="#E59474" opacity="0.6" />
    </svg>
  );
}
