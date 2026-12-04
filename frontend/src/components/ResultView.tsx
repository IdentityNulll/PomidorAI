import { useState, type ReactNode } from 'react';
import { AlertTriangle, BadgeCheck, Pencil } from 'lucide-react';
import { uz } from '../i18n/uz';
import type { ScanDetail } from '../types';
import { Card, ConfidenceBar, SectionTitle } from './ui';
import { CorrectSheet } from './CorrectSheet';
import { DiseaseGuide } from './DiseaseGuide';
import { HealthHeadline, InfoCard, Unsure, ViewBadge } from './ResultParts';
import { CONFIDENCE_FLOOR } from '../lib/confidence';
import { isHealthy } from '../lib/format';

/**
 * The species model knows 7806 plants but only a few hundred have an Uzbek
 * name, so commonName is often empty. Show the scientific name as the
 * heading rather than rendering a blank one.
 */
function displayName(plant: { commonName: string; scientificName: string }): string {
  return plant.commonName || plant.scientificName;
}

export function ResultView({
  scan: initial,
  imageUrl,
  actions,
}: {
  scan: ScanDetail;
  imageUrl?: string;
  /** Rendered under the health card, e.g. the "AI bilan suhbat" button. */
  actions?: ReactNode;
}) {
  // A correction replaces the result in place, so the card updates without
  // re-fetching or bouncing the user back to the scan screen.
  const [scan, setScan] = useState(initial);
  const [correcting, setCorrecting] = useState(false);
  const [thanks, setThanks] = useState(false);
  const plantSure = scan.plant.confidence >= CONFIDENCE_FLOOR;
  const predictions = scan.health.predictions;
  const top = predictions[0];
  const healthSure = !!top && top.confidence >= CONFIDENCE_FLOOR;

  return (
    <div className="space-y-4">
      {imageUrl && (
        <div className="rise-in relative overflow-hidden rounded-[28px] bg-ink-100 shadow-soft dark:bg-night-800">
          <img src={imageUrl} alt={uz.scanPreviewAlt} className="aspect-[4/3] w-full object-cover" />
          <div className="absolute left-3 top-3">
            <ViewBadge view={scan.view ?? ''} />
          </div>
        </div>
      )}

      <Card className="rise-in space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SectionTitle>{uz.resultPlantTitle}</SectionTitle>
          {!imageUrl && <ViewBadge view={scan.view ?? ''} />}
        </div>
        {plantSure ? (
          <>
            <div>
              <h3 className="font-display text-3xl font-semibold leading-tight text-ink-900 dark:text-white">
                {displayName(scan.plant)}
              </h3>
              {scan.plant.commonName && (
                <p className="mt-0.5 text-base italic text-ink-500 dark:text-ink-400">
                  {scan.plant.scientificName}
                </p>
              )}
              {scan.plant.checkedBy === 'claude' && (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-leaf-100 px-3 py-1 text-base font-medium text-leaf-800 dark:bg-leaf-500/15 dark:text-leaf-200">
                  <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                  {uz.checkedByClaude}
                </p>
              )}
            </div>
            <ConfidenceBar label={uz.resultConfidence} value={scan.plant.confidence} />
          </>
        ) : (
          <Unsure />
        )}

        {thanks ? (
          <p className="rounded-2xl bg-leaf-50 p-3 text-base text-leaf-800 dark:bg-leaf-500/10 dark:text-leaf-200">
            {uz.correctSaved}
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-x-2 border-t border-ink-200/60 pt-2 dark:border-night-700">
            <span className="text-base text-ink-500 dark:text-ink-400">{uz.correctPrompt}</span>
            <button
              onClick={() => setCorrecting(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl px-3 text-base font-semibold text-leaf-700 hover:bg-leaf-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-tomato-400/50 dark:text-leaf-300 dark:hover:bg-night-700"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              {uz.correctAction}
            </button>
          </div>
        )}
      </Card>

      {correcting && (
        <CorrectSheet
          scanId={scan.id}
          onSaved={(updated) => {
            setScan(updated);
            setCorrecting(false);
            setThanks(true);
          }}
          onCancel={() => setCorrecting(false)}
        />
      )}

      <Card className="rise-in space-y-4">
        <SectionTitle>{uz.resultHealthTitle}</SectionTitle>
        {healthSure ? (
          <>
            <HealthHeadline prediction={top} />
            {/* The top result gets the full guide; the rest are listed so a
                farmer who recognises a different description can read it. */}
            <DiseaseGuide prediction={top} />

            {predictions.length > 1 && (
              <details className="group rounded-2xl border border-ink-200/70 dark:border-night-700">
                <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between px-4 text-base font-semibold text-ink-800 dark:text-ink-100">
                  {uz.diseaseOthers}
                  <span aria-hidden="true" className="text-ink-500 transition-transform group-open:rotate-180">
                    ▾
                  </span>
                </summary>
                <div className="space-y-4 px-4 pb-4">
                  {predictions.slice(1).map((prediction) => (
                    <div key={prediction.slug ?? prediction.label} className="space-y-2">
                      <ConfidenceBar
                        label={prediction.label}
                        value={prediction.confidence}
                        color={isHealthy(prediction.label) ? 'leaf' : 'tomato'}
                      />
                      <DiseaseGuide prediction={prediction} />
                    </div>
                  ))}
                </div>
              </details>
            )}
          </>
        ) : (
          <Unsure />
        )}
      </Card>

      {actions}

      {plantSure && <InfoCard info={scan.info} />}

      <p className="flex gap-2.5 rounded-2xl bg-amber-50 p-4 text-base leading-relaxed text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <span>{uz.disclaimer}</span>
      </p>
    </div>
  );
}
