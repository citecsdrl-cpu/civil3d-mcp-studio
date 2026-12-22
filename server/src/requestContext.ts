import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestSessionContext {
  pairCode: string | null;
  geminiApiKey: string | null;
  geminiModel: string | null;
}

const sessionStorage = new AsyncLocalStorage<RequestSessionContext>();

export function normalizePairCode(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  return cleaned.length >= 3 ? cleaned : null;
}

export function normalizeGeminiApiKey(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  return cleaned.length >= 10 ? cleaned : null;
}

export function normalizeGeminiModel(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  return cleaned.length >= 3 && /^[a-zA-Z0-9._-]+$/.test(cleaned) ? cleaned : null;
}

export function runWithRequestContext<T>(
  ctx: {
    pairCode?: string | null;
    geminiApiKey?: string | null;
    geminiModel?: string | null;
  },
  fn: () => T
): T {
  return sessionStorage.run(
    {
      pairCode: normalizePairCode(ctx.pairCode),
      geminiApiKey: normalizeGeminiApiKey(ctx.geminiApiKey),
      geminiModel: normalizeGeminiModel(ctx.geminiModel),
    },
    fn
  );
}

export function runWithPairCode<T>(pairCode: string | null, fn: () => T): T {
  return runWithRequestContext({ pairCode }, fn);
}

export function getCurrentPairCode(): string | null {
  return sessionStorage.getStore()?.pairCode ?? null;
}

export function getCurrentGeminiApiKey(): string | null {
  return sessionStorage.getStore()?.geminiApiKey ?? null;
}

export function getCurrentGeminiModel(): string | null {
  return sessionStorage.getStore()?.geminiModel ?? null;
}
