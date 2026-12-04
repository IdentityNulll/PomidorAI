import { useEffect, useRef, useState } from 'react';
import { Camera, RotateCcw, Trash2, WifiOff } from 'lucide-react';
import { uz } from '../i18n/uz';
import { analyzeImage } from '../lib/api';
import { ImageError, prepareImage } from '../lib/image';
import type { ScanDetail } from '../types';
import { ScanningOverlay } from './ScanningOverlay';
import { Button, Card } from './ui';
import { AskCard, HomeHero, RecentScans } from './HomeHero';

type Phase = 'idle' | 'ready' | 'analyzing' | 'error';

export function ScanScreen({
  online,
  reloadKey,
  onResult,
  onOpenChat,
  onOpenHistory,
  onOpenScan,
}: {
  online: boolean;
  reloadKey: number;
  /** The scan is saved; the app moves to its result page. */
  onResult: (scan: ScanDetail) => void;
  onOpenChat: () => void;
  onOpenHistory: () => void;
  onOpenScan: (scanId: string) => void;
}) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [preview, setPreview] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);

  // The preview is an object URL, so it has to be released when it changes.
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const reset = () => {
    setPhase('idle');
    setPreview(null);
    setBlob(null);
    setError(null);
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const prepared = await prepareImage(file);
      setBlob(prepared);
      setPreview(URL.createObjectURL(prepared));
        setPhase('ready');
    } catch (cause) {
      setBlob(null);
      setPreview(null);
      setError(cause instanceof ImageError ? cause.message : uz.errorImageDecode);
      setPhase('error');
    }
  };

  const run = async (image: Blob) => {
    setPhase('analyzing');
    setError(null);
    try {
      const result = await analyzeImage(image);
      onResult(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : uz.errorAnalysisFailed);
      setPhase('error');
    }
  };

  return (
    <div className="space-y-4">
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(event) => {
          void pick(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <input
        ref={galleryInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          void pick(event.target.files?.[0]);
          event.target.value = '';
        }}
      />

      {preview ? (
        <div className="relative overflow-hidden rounded-[28px] bg-ink-100 shadow-soft dark:bg-night-800">
          <img
            src={preview}
            alt={uz.scanPreviewAlt}
            className={[
              'aspect-[4/3] w-full object-cover transition-[filter] duration-500',
              phase === 'analyzing' ? 'brightness-[0.7] saturate-[0.8]' : '',
            ].join(' ')}
          />
          {phase === 'analyzing' && <ScanningOverlay />}
        </div>
      ) : (
        <HomeHero
          onCamera={() => cameraInput.current?.click()}
          onGallery={() => galleryInput.current?.click()}
        />
      )}


      {error && phase !== 'analyzing' && (
        <Card className="space-y-3 border-tomato-200 bg-tomato-50 dark:border-tomato-500/30 dark:bg-tomato-500/10">
          <div>
            <p className="text-base font-semibold text-tomato-800 dark:text-tomato-200">
              {uz.errorTitle}
            </p>
            <p className="text-base text-tomato-700 dark:text-tomato-300">{error}</p>
          </div>
          {blob && (
            <Button
              variant="danger"
              block
              icon={<RotateCcw className="h-5 w-5" />}
              onClick={() => void run(blob)}
            >
              {uz.retry}
            </Button>
          )}
        </Card>
      )}

      {!online && (
        <Card className="flex gap-3 border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10">
          <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
          <div>
            <p className="text-base font-semibold text-amber-900 dark:text-amber-200">
              {uz.offlineTitle}
            </p>
            <p className="text-base leading-relaxed text-amber-800 dark:text-amber-300">
              {uz.offlineMessage}
            </p>
          </div>
        </Card>
      )}

      {phase !== 'analyzing' && blob && (
        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" icon={<Trash2 className="h-5 w-5" />} onClick={reset}>
            {uz.scanRemove}
          </Button>
          <Button
            variant="accent"
            icon={<Camera className="h-5 w-5" />}
            disabled={!online}
            onClick={() => void run(blob)}
          >
            {uz.scanAnalyze}
          </Button>
        </div>
      )}

      {!preview && (
        <>
          <RecentScans reloadKey={reloadKey} onOpen={onOpenScan} onSeeAll={onOpenHistory} />
          <AskCard onOpen={onOpenChat} />
        </>
      )}
    </div>
  );
}
