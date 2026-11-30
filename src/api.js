import { studentBuild } from "./app-config.js";

let expectedAccount = null;
export function configureApiAccount(id) {
  expectedAccount = id ?? null;
}
export async function apiFetch(input, options = {}) {
  if (studentBuild)
    throw new Error("This feature requires a connected server.");
  if (!expectedAccount) return fetch(input, options);
  const url = new URL(
    typeof input === "string" ? input : input.url,
    location.origin,
  );
  let requestOptions = options;
  const guarded =
    expectedAccount &&
    url.origin === location.origin &&
    url.pathname.startsWith("/api/") &&
    url.pathname !== "/api/account";
  if (guarded) {
    const headers = new Headers(
      input instanceof Request ? input.headers : undefined,
    );
    new Headers(options.headers).forEach((value, key) =>
      headers.set(key, value),
    );
    headers.set("X-Noor-Account", expectedAccount);
    requestOptions = { ...options, headers };
  }
  const response = await fetch(input, requestOptions);
  if (guarded && response.status === 401)
    dispatchEvent(new Event("noor-account-changed"));
  return response;
}
