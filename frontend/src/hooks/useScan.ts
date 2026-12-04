import { useEffect, useState } from 'react';
import { getScan } from '../lib/api';
import type { ScanDetail } from '../types';

/** Load one saved scan by id; `initial` skips the request when we already have it. */
export function useScan(scanId: string, initial?: ScanDetail | null) {
  const [scan, setScan] = useState<ScanDetail | null>(
    initial && initial.id === scanId ? initial : null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (scan && scan.id === scanId) return;
    let active = true;
    setScan(null);
    setError(null);
    getScan(scanId)
      .then((result) => active && setScan(result))
      .catch((cause: Error) => active && setError(cause.message));
    return () => {
      active = false;
    };
    // `scan` is deliberately left out: refetch only when the id changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanId]);

  return { scan, error };
}
