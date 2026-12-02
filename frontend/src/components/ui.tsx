import type { ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'accent' | 'secondary' | 'danger' | 'ghost';
  icon?: ReactNode;
  block?: boolean;
};

const VARIANTS = {
  // Olive: the everyday action.
  primary:
    'bg-leaf-700 text-paper hover:bg-leaf-800 active:bg-leaf-900 shadow-soft dark:bg-leaf-300 dark:text-night-900 dark:hover:bg-leaf-200',
  // Terracotta: the ONE thing a screen most wants you to do.
  accent:
    'bg-tomato-600 text-paper hover:bg-tomato-700 active:bg-tomato-800 shadow-lift',
  secondary:
    'bg-paper text-ink-800 border border-ink-200 hover:bg-ink-100 active:bg-ink-200 dark:bg-night-800 dark:text-ink-100 dark:border-night-600 dark:hover:bg-night-700',
  danger: 'bg-tomato-700 text-paper hover:bg-tomato-800 active:bg-tomato-800',
  ghost:
    'text-ink-600 hover:bg-ink-100 active:bg-ink-200 dark:text-ink-300 dark:hover:bg-night-700',
} as const;

export function Button({
  variant = 'primary',
  icon,
  block,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      className={[
        'inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl px-5',
        'text-base font-semibold transition-all duration-150',
        'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-tomato-400/50',
        'disabled:cursor-not-allowed disabled:opacity-50',
        'motion-safe:active:scale-[0.97]',
        block ? 'w-full' : '',
        VARIANTS[variant],
        className,
      ].join(' ')}
    >
      {icon}
      {children}
    </button>
  );
}

export function Card({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={[
        'rounded-[28px] border border-ink-200/70 bg-paper p-5 shadow-soft',
        'dark:border-night-700 dark:bg-night-800 dark:shadow-none',
        className,
      ].join(' ')}
    >
      {children}
    </section>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2
      data-chrome
      // An <h2> for structure, but a small label in look: keep it in Inter.
      className="font-sans text-xs font-bold uppercase tracking-[0.14em] text-ink-500 dark:text-ink-400"
      style={{ fontFamily: 'Inter, system-ui, sans-serif' }}
    >
      {children}
    </h2>
  );
}

export function ConfidenceBar({
  label,
  value,
  emphasis = false,
  color = 'leaf',
}: {
  label: string;
  value: number;
  emphasis?: boolean;
  /** Tomato for a disease: a full green bar must never read as "good news". */
  color?: 'leaf' | 'tomato';
}) {
  const percent = Math.round(value * 100);
  const tone =
    color === 'tomato'
      ? emphasis
        ? 'bg-tomato-500 dark:bg-tomato-400'
        : 'bg-tomato-300 dark:bg-tomato-500/70'
      : emphasis
        ? 'bg-leaf-600 dark:bg-leaf-300'
        : 'bg-leaf-300 dark:bg-leaf-500/70';

  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span
          className={[
            'text-base',
            emphasis
              ? 'font-semibold text-ink-900 dark:text-ink-50'
              : 'text-ink-700 dark:text-ink-200',
          ].join(' ')}
        >
          {label}
        </span>
        <span
          data-chrome
          className="shrink-0 text-sm font-semibold tabular-nums text-ink-500 dark:text-ink-400"
        >
          {percent}%
        </span>
      </div>
      <div
        className="h-3 overflow-hidden rounded-full bg-ink-100 dark:bg-night-700"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <div
          className={`h-full rounded-full transition-[width] duration-700 motion-reduce:transition-none ${tone}`}
          style={{ width: `${Math.max(percent, 2)}%` }}
        />
      </div>
    </div>
  );
}

/** The big serif heading at the top of a tab. */
export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="px-1 pb-1 pt-2">
      <h1 className="text-[1.75rem] font-semibold leading-tight text-ink-900 dark:text-white">
        {children}
      </h1>
      {sub && <p className="mt-1 text-base text-ink-600 dark:text-ink-300">{sub}</p>}
    </div>
  );
}
