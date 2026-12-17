// Node >= 25 ships an experimental global localStorage/sessionStorage that is
// undefined unless --localstorage-file is passed, and it shadows jsdom's Storage.
// node:lts is Node 26 now, so restore jsdom's Storage when that happens.
class MemoryStorage {
  constructor() { this._data = new Map() }
  get length() { return this._data.size }
  key(i) { return Array.from(this._data.keys())[i] ?? null }
  getItem(k) { return this._data.has(String(k)) ? this._data.get(String(k)) : null }
  setItem(k, v) { this._data.set(String(k), String(v)) }
  removeItem(k) { this._data.delete(String(k)) }
  clear() { this._data.clear() }
}

for (const name of ['localStorage', 'sessionStorage']) {
  let usable = false
  try { usable = !!globalThis[name] && typeof globalThis[name].getItem === 'function' } catch (e) { usable = false }
  if (!usable) {
    // Prefer jsdom's real Storage (exposed by vitest as globalThis.jsdom) so that
    // spies on Storage.prototype keep working; fall back to an in-memory store.
    let storage
    try { storage = globalThis.jsdom?.window?.[name] } catch (e) { storage = undefined }
    if (!storage) storage = new MemoryStorage()
    Object.defineProperty(globalThis, name, { value: storage, configurable: true, writable: true })
    if (typeof window !== 'undefined' && window !== globalThis)
      Object.defineProperty(window, name, { value: storage, configurable: true, writable: true })
  }
}
