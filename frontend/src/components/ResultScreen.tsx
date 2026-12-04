import { Camera, Loader2, MessageCircle } from 'lucide-react';
import { uz } from '../i18n/uz';
import { scanImageUrl } from '../lib/api';
import { useScan } from '../hooks/useScan';
import type { ScanDetail } from '../types';
import { ResultView } from './ResultView';
import { ChatSheet } from './ChatSheet';
import { Button } from './ui';

/** #/natija/<id>: the result of the scan just taken, with its own address. */
export function ResultScreen({
  scanId,
  initial,
  chatOpen,
  onOpenChat,
  onCloseChat,
  onNewScan,
}: {
  scanId: string;
  /** The analyze response, so the page shows at once instead of refetching. */
  initial: ScanDetail | null;
  chatOpen: boolean;
  onOpenChat: () => void;
  onCloseChat: () => void;
  onNewScan: () => void;
}) {
  const { scan, error } = useScan(scanId, initial);

  if (error) {
    return (
      <p className="rounded-2xl bg-tomato-50 p-4 text-base text-tomato-700 dark:bg-tomato-500/10 dark:text-tomato-300">
        {error}
      </p>
    );
  }
  if (!scan) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-leaf-600" aria-label={uz.loading} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ResultView
        scan={scan}
        imageUrl={scanImageUrl(scan.id)}
        actions={
          <Button
            variant="accent"
            block
            icon={<MessageCircle className="h-5 w-5" />}
            onClick={onOpenChat}
          >
            {uz.chatOpen}
          </Button>
        }
      />
      <Button variant="secondary" block icon={<Camera className="h-5 w-5" />} onClick={onNewScan}>
        {uz.resultNewScan}
      </Button>
      {chatOpen && (
        <ChatSheet
          scanId={scan.id}
          plantName={scan.plant.commonName || scan.plant.scientificName}
          onClose={onCloseChat}
        />
      )}
    </div>
  );
}
