const GEMINI_KEY_STORAGE = 'c3d_studio_gemini_api_key';
const GEMINI_MODEL_STORAGE = 'c3d_studio_gemini_model';
const PAIR_CODE_STORAGE = 'c3d_studio_pair_code';
const AUTH_USER_STORAGE = 'c3d_studio_auth_user';

export function getStoredGeminiKey(): string {
  try {
    return (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function setStoredGeminiKey(apiKey: string): void {
  try {
    const cleaned = apiKey.trim();
    if (cleaned) localStorage.setItem(GEMINI_KEY_STORAGE, cleaned);
    else localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch {
    // ignore
  }
}

export function getStoredGeminiModel(): string {
  try {
    return (localStorage.getItem(GEMINI_MODEL_STORAGE) || 'gemini-2.5-flash').trim();
  } catch {
    return 'gemini-2.5-flash';
  }
}

export function setStoredGeminiModel(model: string): void {
  try {
    const cleaned = model.trim();
    if (cleaned) localStorage.setItem(GEMINI_MODEL_STORAGE, cleaned);
    else localStorage.removeItem(GEMINI_MODEL_STORAGE);
  } catch {
    // ignore
  }
}

export function getStoredPairCode(): string {
  try {
    return (localStorage.getItem(PAIR_CODE_STORAGE) || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

export function setStoredPairCode(code: string): void {
  try {
    const cleaned = code.trim().toUpperCase();
    if (cleaned) localStorage.setItem(PAIR_CODE_STORAGE, cleaned);
    else localStorage.removeItem(PAIR_CODE_STORAGE);
  } catch {
    // ignore
  }
}

export function getStoredAuthUser(): { email: string; name: string; role: string } | null {
  try {
    const raw = localStorage.getItem(AUTH_USER_STORAGE);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredAuthUser(user: { email: string; name: string; role: string } | null): void {
  try {
    if (user) localStorage.setItem(AUTH_USER_STORAGE, JSON.stringify(user));
    else localStorage.removeItem(AUTH_USER_STORAGE);
  } catch {
    // ignore
  }
}

export function buildApiHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  const pairCode = getStoredPairCode();
  const apiKey = getStoredGeminiKey();
  const model = getStoredGeminiModel();
  if (pairCode) headers['X-Pair-Code'] = pairCode;
  if (apiKey) headers['X-Gemini-Api-Key'] = apiKey;
  if (model) headers['X-Gemini-Model'] = model;
  return headers;
}
