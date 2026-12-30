import axios from 'axios';

export function apiErrorText(error: unknown, fallback = 'Request failed'): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { error?: { message?: string; details?: unknown }; message?: string } | undefined;
    const message = data?.error?.message || data?.message || error.message || fallback;
    const details = Array.isArray(data?.error?.details) ? data.error.details : [];
    const fields = details.flatMap((detail: unknown) => {
      if (!detail || typeof detail !== 'object' || !('message' in detail) || typeof detail.message !== 'string') return [];
      const field = 'field' in detail && typeof detail.field === 'string' ? detail.field : '';
      return [field ? `${field}: ${detail.message}` : detail.message];
    });
    return fields.length ? `${message} — ${fields.slice(0, 5).join('; ')}` : message;
  }
  return error instanceof Error ? error.message || fallback : fallback;
}

export function apiErrorStatus(error: unknown): number | undefined {
  return axios.isAxiosError(error) ? error.response?.status : undefined;
}
