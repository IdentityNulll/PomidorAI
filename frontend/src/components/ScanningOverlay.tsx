import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { uz } from '../i18n/uz';

/**
 * Shown over the photo while the models run: a sweeping line, corner marks
 * like a viewfinder, and which step is running. The steps advance on a timer
 * - the server does not report progress - so they describe the work, not
 * promise a timing.
 */
export function ScanningOverlay() {
  const steps = [uz.scanStepPlant, uz.scanStepHealth];
  const [step, setStep] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setStep(1), 1800);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="absolute inset-0" role="status" aria-live="polite">
      <div aria-hidden="true" className="absolute inset-0 overflow-hidden">
        <div className="scan-line h-[10%] w-full bg-gradient-to-b from-transparent via-leaf-200/70 to-transparent" />
      </div>
      {['left-4 top-4 border-l-4 border-t-4 rounded-tl-xl', 'right-4 top-4 border-r-4 border-t-4 rounded-tr-xl',
        'left-4 bottom-4 border-l-4 border-b-4 rounded-bl-xl', 'right-4 bottom-4 border-r-4 border-b-4 rounded-br-xl',
      ].map((corner) => (
        <span key={corner} aria-hidden="true" className={`absolute h-8 w-8 border-paper/90 ${corner}`} />
      ))}
      <div className="absolute inset-x-14 bottom-5 rounded-2xl bg-night-900/75 px-4 py-3 text-paper backdrop-blur">
        <p className="flex items-center gap-2 text-base font-semibold">
          <Loader2 className="h-5 w-5 shrink-0 animate-spin" aria-hidden="true" />
          {uz.analyzing}
        </p>
        <p className="mt-0.5 text-base text-ink-100">{steps[step]}</p>
      </div>
    </div>
  );
}
