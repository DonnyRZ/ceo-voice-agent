export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly fields: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ErrorPayload {
  message?: string;
  fields?: Record<string, string>;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const controller = new AbortController();
  let timedOut = false;
  const cancel = () => controller.abort(init.signal?.reason);
  if (init.signal?.aborted) cancel();
  else init.signal?.addEventListener('abort', cancel, { once: true });
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 30_000);
  try {
    const response = await fetch(path, { ...init, headers, signal: controller.signal, credentials: 'same-origin' });
    if (response.status === 204) return undefined as T;

    const contentType = response.headers.get('Content-Type') ?? '';
    if (!contentType.includes('json')) {
      throw new ApiError(response.status, 'Respons server tidak dapat dibaca.');
    }

    let data: T | ErrorPayload;
    try { data = await response.json() as T | ErrorPayload; }
    catch (error) {
      if (controller.signal.aborted) throw error;
      throw new ApiError(502, 'Respons server tidak dapat dibaca.');
    }
    if (!response.ok) {
      const error = data as ErrorPayload | null;
      throw new ApiError(
        response.status,
        error?.message || 'Permintaan tidak berhasil. Coba lagi.',
        error?.fields,
      );
    }
    return data as T;
  } catch (error) {
    if (error instanceof ApiError || init.signal?.aborted) throw error;
    throw new ApiError(0, timedOut
      ? 'Server belum merespons. Coba lagi.' : 'Server belum dapat dihubungi. Coba lagi.');
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener('abort', cancel);
  }
}
