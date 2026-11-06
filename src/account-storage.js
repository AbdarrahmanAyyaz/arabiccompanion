export function accountStorage(userId, backing = globalThis.localStorage) {
  const prefix = `noor-account:${encodeURIComponent(userId)}:`;
  return {
    storageArea: backing,
    eventKey: (key) => prefix + key,
    getItem: (key) => backing.getItem(prefix + key),
    setItem: (key, value) => backing.setItem(prefix + key, value),
    removeItem: (key) => backing.removeItem(prefix + key),
  };
}
