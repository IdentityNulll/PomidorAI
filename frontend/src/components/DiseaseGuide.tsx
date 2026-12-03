import type { ReactNode } from 'react';
import { AlertCircle, ChevronDown, Eye, HelpCircle, ShieldCheck, Wrench } from 'lucide-react';
import { uz } from '../i18n/uz';
import type { HealthPrediction } from '../types';

/**
 * What a diagnosis actually means.
 *
 * A name and a percentage are useless to someone standing in their garden.
 * The backend sends the whole library entry with every prediction; it is
 * folded into sections so the page is not a wall of text, with "what to do
 * now" - the reason the farmer opened the app - open from the start.
 */

function Section({
  icon,
  title,
  open = false,
  action = false,
  children,
}: {
  icon: ReactNode;
  title: string;
  open?: boolean;
  action?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="group border-t border-ink-200/60 first:border-t-0 dark:border-night-700">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 py-2 text-base font-semibold text-ink-900 dark:text-white">
        <span
          aria-hidden="true"
          className={[
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
            action
              ? 'bg-tomato-600 text-paper'
              : 'bg-leaf-100 text-leaf-700 dark:bg-leaf-500/15 dark:text-leaf-300',
          ].join(' ')}
        >
          {icon}
        </span>
        <span className="flex-1">{title}</span>
        <ChevronDown
          className="h-5 w-5 shrink-0 text-ink-500 transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="pb-3 pl-12">{children}</div>
    </details>
  );
}

function Bullets({ items, action = false }: { items: string[]; action?: boolean }) {
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li key={item} className="flex gap-2.5 text-base leading-relaxed text-ink-700 dark:text-ink-200">
          <span
            aria-hidden="true"
            className={`mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full ${action ? 'bg-tomato-500' : 'bg-leaf-500'}`}
          />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

const PROSE = 'text-base leading-relaxed text-ink-700 dark:text-ink-200';

export function DiseaseGuide({ prediction }: { prediction: HealthPrediction }) {
  const signs = prediction.signs ?? [];
  const whatToDo = prediction.whatToDo ?? [];
  const prevent = prediction.prevent ?? [];

  // Older scans, saved before the library existed, carry no guidance.
  if (!prediction.whatIsIt && !signs.length && !whatToDo.length) return null;

  return (
    <div className="rounded-2xl bg-ink-50 px-4 py-1 dark:bg-night-900">
      {prediction.alsoCalled && (
        <p className="pt-3 text-base text-ink-600 dark:text-ink-300">
          <span className="font-semibold">{uz.diseaseAlsoCalled}:</span> {prediction.alsoCalled}
        </p>
      )}
      {whatToDo.length > 0 && (
        <Section icon={<Wrench className="h-5 w-5" />} title={uz.diseaseWhatToDo} open action>
          <Bullets items={whatToDo} action />
        </Section>
      )}
      {prediction.whatIsIt && (
        <Section icon={<HelpCircle className="h-5 w-5" />} title={uz.diseaseWhatIsIt}>
          <p className={PROSE}>{prediction.whatIsIt}</p>
        </Section>
      )}
      {signs.length > 0 && (
        <Section icon={<Eye className="h-5 w-5" />} title={uz.diseaseSigns}>
          <Bullets items={signs} />
        </Section>
      )}
      {prediction.whyItHappens && (
        <Section icon={<AlertCircle className="h-5 w-5" />} title={uz.diseaseWhy}>
          <p className={PROSE}>{prediction.whyItHappens}</p>
        </Section>
      )}
      {prevent.length > 0 && (
        <Section icon={<ShieldCheck className="h-5 w-5" />} title={uz.diseasePrevent}>
          <Bullets items={prevent} />
        </Section>
      )}
    </div>
  );
}
