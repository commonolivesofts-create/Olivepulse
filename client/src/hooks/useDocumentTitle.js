import { useEffect } from 'react';

/** Sets the browser tab title, e.g. "Employees · OlivePulse". */
export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · OlivePulse` : 'OlivePulse';
  }, [title]);
}
