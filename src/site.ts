import type { PageId } from './types';
import { pages } from './page-config.ts';

export const contactEmail = 'automatyka@delitech.pl';

export const previewPlannerUrl = 'https://knx-staging.intelispaces.pl/editor';

export interface SiteConfig {
  page: PageId;
  urls: Record<PageId, string>;
  endpoint?: string;
  plannerUrl: string;
  preview: boolean;
}

// Only deployment settings travel in HTML. Visible text comes directly from components.
export const siteConfig = (): SiteConfig | undefined => (globalThis as any).__INTELISPACES__;

export function createSiteConfig(page: PageId, base: string, preview: boolean): SiteConfig {
  return {
    page,
    urls: Object.fromEntries(Object.entries(pages).map(([key, entry]) => [key, base + entry.path.slice(1)])) as Record<PageId, string>,
    endpoint: preview ? undefined : 'https://knx.delitech.pl/api/inquiries',
    plannerUrl: preview ? previewPlannerUrl : 'https://knx.delitech.pl/',
    preview,
  };
}

export function pageFromPath(pathname: string, base = '/'): PageId {
  const relative = '/' + pathname.slice(base.length).replace(/^\/+/, '').replace(/(^|\/)index\.html$/, '$1');
  const path = relative.replace(/\/?$/, '/');
  return (Object.entries(pages).find(([, page]) => page.path === path || page.previousPath === path)?.[0] as PageId) || 'home';
}

export function plannerUrl(): string {
  return siteConfig()?.plannerUrl || 'https://knx.delitech.pl/';
}

export function plannerDocumentUrl(page: 'regulamin' | 'polityka-prywatnosci'): string {
  return new URL('/' + page, plannerUrl()).href;
}

export function pageUrl(page: PageId, hash?: string): string {
  return (siteConfig()?.urls[page] || pages[page].path) + (hash ? '#' + hash : '');
}

export class InquiryValidationError extends Error {
  readonly fields: string[];
  constructor(fields: string[]) {
    super('Sprawdź dane w formularzu.');
    this.fields = fields;
  }
}

export async function submitInquiry(values: Record<string, unknown>): Promise<string> {
  const config = siteConfig();
  if (!config?.endpoint) throw new Error('To podgląd strony. Aby przesłać zgłoszenie, otwórz automatyka.delitech.pl.');
  const body = new FormData();
  body.set('payload', JSON.stringify(values));
  const response = await fetch(config.endpoint, {
    method: 'POST', body, credentials: 'omit', headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout?.(30000),
  });
  if (response.status === 429) throw new Error('Osiągnięto limit zgłoszeń. Spróbuj ponownie później.');
  const data = await response.json().catch(() => null);
  if (response.status === 422 && data?.errors && values.kind === 'planner_access') {
    throw new InquiryValidationError(Object.keys(data.errors));
  }
  if (!response.ok || typeof data?.reference !== 'string' || !data.reference) {
    throw new Error('Nie udało się zapisać zgłoszenia. Spróbuj ponownie.');
  }
  return data.reference;
}
