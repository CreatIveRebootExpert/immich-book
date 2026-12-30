export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string, public details?: unknown) {
    super(message);
  }
}

/** JSON-Aufruf der eigenen API mit verständlichen Fehlern */
export async function api<T>(url: string, init?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<T> {
  let res: Response;
  const isForm = init?.body instanceof FormData;
  try {
    res = await fetch(url, {
      method: init?.method ?? (init?.body === undefined ? "GET" : "POST"),
      headers: init?.body === undefined || isForm ? undefined : { "content-type": "application/json" },
      body: init?.body === undefined ? undefined : isForm ? (init.body as FormData) : JSON.stringify(init.body),
      signal: init?.signal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new ApiError(0, "Der Fotobuch-Server ist nicht erreichbar.");
  }
  // Ein Abbruch kann auch erst beim Lesen der Antwort kommen; er darf nicht als leere Antwort durchgehen.
  const data = await res.json().catch((e) => { if (init?.signal?.aborted) throw e; return {}; });
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Fehler ${res.status}`, data.code, data.details);
  return data as T;
}
