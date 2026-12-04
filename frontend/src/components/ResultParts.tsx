import { AlertTriangle, BadgeCheck, CalendarDays, CheckCircle2, Droplets, Mountain, Sprout, Sun } from 'lucide-react';
import { uz } from '../i18n/uz';
import type { HealthPrediction, ScanDetail } from '../types';
import { Card, ConfidenceBar, SectionTitle } from './ui';
import { isHealthy } from '../lib/format';

/** The backend reports what kind of photo it read: hosil, o'simlik or barg. */
const VIEW_LABELS: Record<string, string> = {
  hosil: uz.viewHosil,
  "o'simlik": uz.viewPlant,
  barg: uz.viewLeaf,
};

/** Sits on top of the photo, so it carries its own backdrop. */
export function ViewBadge({ view }: { view: string }) {
  const label = VIEW_LABELS[view];
  if (!label) return null;
  return (
    <span className="inline-flex items-center rounded-full bg-paper/90 px-3 py-1 text-base font-medium text-leaf-800 shadow-soft backdrop-blur">
      {uz.viewLabel}: {label}
    </span>
  );
}

export function Unsure() {
  return (
    <p className="rounded-2xl bg-ink-100 p-4 text-base leading-relaxed text-ink-700 dark:bg-night-700 dark:text-ink-200">
      {uz.resultUnsure}
    </p>
  );
}

/**
 * The answer to "is my plant sick?", coloured so it reads at a glance:
 * terracotta for a disease, olive for healthy.
 */
export function HealthHeadline({ prediction }: { prediction: HealthPrediction }) {
  const healthy = isHealthy(prediction.label);
  const Icon = healthy ? CheckCircle2 : AlertTriangle;
  return (
    <div
      className={[
        'space-y-3 rounded-3xl p-4',
        healthy
          ? 'bg-leaf-100 dark:bg-leaf-500/15'
          : 'bg-tomato-50 ring-1 ring-tomato-200 dark:bg-tomato-500/10 dark:ring-tomato-500/30',
      ].join(' ')}
    >
      <div className="flex items-start gap-3">
        <span
          className={[
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-paper',
            healthy ? 'bg-leaf-600' : 'bg-tomato-600',
          ].join(' ')}
        >
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p
            className={[
              'text-base font-semibold',
              healthy ? 'text-leaf-800 dark:text-leaf-200' : 'text-tomato-700 dark:text-tomato-200',
            ].join(' ')}
          >
            {healthy ? uz.statusHealthy : uz.statusSick}
          </p>
          <h3 className="font-display text-2xl font-semibold leading-tight text-ink-900 dark:text-white">
            {prediction.label}
          </h3>
          {prediction.label === uz.healthy && (
            <p className="mt-1 text-base text-ink-700 dark:text-ink-200">{uz.statusHealthyText}</p>
          )}
        </div>
      </div>
      <ConfidenceBar
        label={uz.resultConfidence}
        value={prediction.confidence}
        color={healthy ? 'leaf' : 'tomato'}
        emphasis
      />
      {prediction.checkedBy === 'claude' && (
        <p className="inline-flex items-center gap-1.5 rounded-full bg-paper/80 px-3 py-1 text-base font-medium text-ink-700 dark:bg-night-800 dark:text-ink-200">
          <BadgeCheck className="h-4 w-4" aria-hidden="true" />
          {uz.checkedByClaude}
        </p>
      )}
    </div>
  );
}

export function InfoCard({ info }: { info: ScanDetail['info'] }) {
  const facts = [
    { icon: Droplets, label: uz.resultWater, value: info.water },
    { icon: Sun, label: uz.resultSunlight, value: info.sunlight },
    { icon: Mountain, label: uz.resultSoil, value: info.soil },
    { icon: CalendarDays, label: uz.resultSeason, value: info.season },
    { icon: Sprout, label: uz.resultHowItGrows, value: info.howItGrows },
  ];

  return (
    <Card className="space-y-5">
      <SectionTitle>{uz.resultInfoTitle}</SectionTitle>

      <p className="text-base leading-relaxed text-ink-700 dark:text-ink-200">
        {info.description}
      </p>

      <dl className="divide-y divide-ink-200/60 dark:divide-night-700">
        {facts.map(({ icon: Icon, label, value }) => (
          <div key={label} className="flex gap-3 py-3 first:pt-0 last:pb-0">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-leaf-100 text-leaf-700 dark:bg-leaf-500/15 dark:text-leaf-300">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <dt className="text-base font-semibold text-ink-900 dark:text-white">{label}</dt>
              <dd className="text-base leading-relaxed text-ink-600 dark:text-ink-300">
                {value}
              </dd>
            </div>
          </div>
        ))}
      </dl>

      {info.commonDiseases.length > 0 && (
        <div>
          <h4 className="mb-2 text-base font-semibold text-ink-900 dark:text-white">
            {uz.resultCommonDiseases}
          </h4>
          <ul className="flex flex-wrap gap-2">
            {info.commonDiseases.map((disease) => (
              <li
                key={disease}
                className="rounded-full bg-tomato-50 px-3 py-1.5 text-base font-medium text-tomato-700 dark:bg-tomato-500/15 dark:text-tomato-200"
              >
                {disease}
              </li>
            ))}
          </ul>
        </div>
      )}

      {info.careTips.length > 0 && (
        <div>
          <h4 className="mb-2 text-base font-semibold text-ink-900 dark:text-white">
            {uz.resultCareTips}
          </h4>
          <ul className="space-y-2">
            {info.careTips.map((tip) => (
              <li
                key={tip}
                className="flex gap-2.5 text-base leading-relaxed text-ink-600 dark:text-ink-300"
              >
                <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-leaf-500" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
