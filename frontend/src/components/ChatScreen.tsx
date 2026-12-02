import { uz } from '../i18n/uz';
import { ChatPanel } from './ChatPanel';

const SUGGESTIONS = [uz.chatSuggest1, uz.chatSuggest2, uz.chatSuggest3, uz.chatSuggest4];

/** The Suhbat tab: general questions, no scan attached. */
export function ChatScreen() {
  return (
    <ChatPanel
      intro={{ title: uz.chatTitle, text: uz.chatIntro }}
      suggestions={SUGGESTIONS}
      safeArea={false}
    />
  );
}
