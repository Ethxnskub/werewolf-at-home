import { useCallback } from 'react';
import { errorText, type ActionResult, type Language } from '../api';
import { useLatest } from '../hooks';
import { actionLabel, pick } from '../i18n';
import { refusalText } from '../refusals';

/** Does something in the room and tells the person when it did not work. Returns whether it did. */
export type Send = (event: string, payload?: unknown) => Promise<boolean>;

export function useSend(
  act: (event: string, payload?: unknown) => Promise<ActionResult>,
  lang: Language,
  onProblem: (action: string, message: string) => void
): Send {
  const report = useLatest(onProblem);
  return useCallback(
    async (event, payload) => {
      const problem = await act(event, payload).then(
        ({ ok, error }) => (ok ? null : refusalText(error ?? 'Something went wrong. Try again.', lang)),
        (error: unknown) => errorText(error, pick(lang, 'Connection problem.', 'การเชื่อมต่อมีปัญหา'))
      );
      if (problem !== null) report.current(actionLabel(event, lang), problem);
      return problem === null;
    },
    [act, lang, report]
  );
}
