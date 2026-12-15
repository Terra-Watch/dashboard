import { useTranslation } from 'react-i18next';

export type Tt = (key: string, fallback: string, opts?: Record<string, unknown>) => string;
/** Translation with an English fallback, in the shape the helpers in model.ts take. */
export function useTt(): Tt {
  const { t } = useTranslation();
  return (k, d, o) => t(k, { defaultValue: d, ...o }) as string;
}
