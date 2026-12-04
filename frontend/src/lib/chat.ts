import { uz } from '../i18n/uz';
import { getBackendUrl } from './backend';

export type ChatRole = 'user' | 'assistant';
export interface ChatMessage {
  role: ChatRole;
  content: string;
}

const api = (path: string) => `${getBackendUrl()}/api${path}`;
const CREDENTIALS: RequestInit = { credentials: 'include' };

export interface ChatInfo {
  /** Can the assistant answer right now? */
  available: boolean;
  /** Is the server's online (Claude) mode on? */
  cloud: boolean;
}

/** The assistant's state. Never throws. */
export async function getChatInfo(): Promise<ChatInfo> {
  try {
    const response = await fetch(api('/chat/status'), CREDENTIALS);
    if (!response.ok) return { available: false, cloud: false };
    const body = await response.json();
    return { available: Boolean(body.available), cloud: Boolean(body.cloud) };
  } catch {
    return { available: false, cloud: false };
  }
}

export async function getChatStatus(): Promise<boolean> {
  return (await getChatInfo()).available;
}

export async function getScanChat(scanId: string): Promise<ChatMessage[]> {
  const response = await fetch(api(`/scans/${scanId}/chat`), CREDENTIALS);
  if (!response.ok) throw new Error(uz.chatError);
  return response.json();
}

/**
 * POST a question and hand each piece of the answer to onChunk as it is
 * written. The backend streams plain text, so the farmer sees words appear
 * instead of staring at a spinner while the model runs on a laptop CPU.
 */
async function stream(
  path: string,
  body: unknown,
  onChunk: (text: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(api(path), {
    ...CREDENTIALS,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok || !response.body) throw new Error(uz.chatError);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const text = decoder.decode(value, { stream: true });
    if (text) onChunk(text);
  }
  const tail = decoder.decode();
  if (tail) onChunk(tail);
}

/** Ask about one saved scan; the server keeps the conversation. */
export function askAboutScan(
  scanId: string,
  message: string,
  onChunk: (text: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  return stream(`/scans/${scanId}/chat`, { message }, onChunk, signal);
}

/** General question with no scan; the client keeps the conversation. */
export function askFree(
  messages: ChatMessage[],
  onChunk: (text: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  return stream('/chat', { messages }, onChunk, signal);
}
