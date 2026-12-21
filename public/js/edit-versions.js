(() => {
  'use strict';

  const VERSION_PREFIX = 'edit-version:';
  const LEGACY_RECORD_PREFIX = '\u0000ecnu-oj-edit:';
  const VERSION_KEY = /^edit-version:((?:note|draft|runin)-[\w-]+):([\w-]+)$/;
  const isEditKey = key => typeof key === 'string' && /^(?:note|draft|runin)-[\w-]+$/.test(key);
  const versionBase = key => typeof key === 'string' ? key.match(VERSION_KEY)?.[1] || null : null;
  const versionKey = (key, id) => VERSION_PREFIX + key + ':' + id;

  function parseVersion(key, raw) {
    const slotId = key.match(VERSION_KEY)?.[2];
    const compactedLegacy = !slotId && isEditKey(key) && raw?.startsWith(LEGACY_RECORD_PREFIX);
    if (!slotId && !compactedLegacy) return null;
    try {
      const record = JSON.parse(compactedLegacy ? raw.slice(LEGACY_RECORD_PREFIX.length) : raw);
      const id = record?.revision ?? slotId;
      if (typeof id !== 'string' || !/^[\w-]+$/.test(id) ||
          typeof record.text !== 'string' || !Number.isSafeInteger(record.savedAt) || record.savedAt < 0 ||
          !Array.isArray(record.replaces) || !record.replaces.every(old => typeof old === 'string' && /^[\w-]+$/.test(old) && old !== id)) {
        return null;
      }
      return { id, text:record.text, savedAt:record.savedAt, replaces:record.replaces, storageKey:key };
    } catch { return null; }
  }

  function storageKeys(storage) {
    const keys = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key !== null) keys.push(key);
    }
    return keys;
  }

  // 每次批量读取使用本次的键快照，跨页写入和导入结束后自动读到新版本。
  function groupVersionKeys(keys) {
    const groups = new Map();
    for (const name of keys) {
      const base = versionBase(name);
      if (!base) continue;
      if (!groups.has(base)) groups.set(base, []);
      groups.get(base).push(name);
    }
    return groups;
  }

  function storedEdit(storage, key, keys = storageKeys(storage)) {
    const legacy = storage.getItem(key);
    const compactedLegacy = parseVersion(key, legacy);
    const versions = keys.filter(name => versionBase(name) === key)
      .map(name => parseVersion(name, storage.getItem(name))).filter(Boolean);
    if (compactedLegacy) versions.push(compactedLegacy);
    return { versions, legacyText:compactedLegacy ? '' : legacy ?? '' };
  }

  function readEdit(storage, key, keys) {
    const {versions, legacyText} = storedEdit(storage, key, keys);
    const retired = new Set(versions.flatMap(version => version.replaces));
    const active = versions.filter(version => !retired.has(version.id))
      .sort((a, b) => b.savedAt - a.savedAt || a.id.localeCompare(b.id));
    const current = active[0] || { id:null, text:legacyText, savedAt:0, replaces:[], storageKey:key };
    return { current, versions:active };
  }

  function createEditStore({ getStorage, writeValue, lockEdits, newId = () => crypto.randomUUID(), now = Date.now }) {
    const opened = new Map();

    function read(key, keys) {
      try { return readEdit(getStorage(), key, keys); }
      catch { return { current:{ id:null, text:'', savedAt:0, replaces:[] }, versions:[] }; }
    }

    function open(key) {
      const {current} = read(key);
      opened.set(key, current);
      return current;
    }

    function save(key, text, {keepPrevious = false, selectedVersion = null} = {}) {
      let base = selectedVersion || opened.get(key) || open(key);
      if (keepPrevious && !base.id) {
        const checkpoint = save(key, base.text);
        if (!checkpoint.ok) return checkpoint;
        base = opened.get(key);
      }
      let parents = [];
      try {
        if (base.id && !keepPrevious) {
          const ancestry = new Set([...base.replaces, base.id]);
          parents = storedEdit(getStorage(), key).versions.filter(version => ancestry.has(version.id))
            .map(({id, storageKey}) => ({id, storageKey}));
        }
      } catch {}
      const id = newId();
      const savedAt = keepPrevious || selectedVersion
        ? Math.max(now(), read(key).current.savedAt + 1)
        : Math.max(now(), base.savedAt + 1);
      const replaces = parents.map(parent => parent.id);
      const storageKey = versionKey(key, id);
      // 独立键让基于同一底稿的两次保存都能写入。
      const result = writeValue(storageKey, JSON.stringify({text, savedAt, replaces}));
      if (!result.ok) return result;
      opened.set(key, { id, text, savedAt, replaces, storageKey });
      if (parents.length) {
        const retire = () => {
          try {
            const storage = getStorage();
            // 等锁期间可能已从备份还原。只有仍被已存版本淘汰的旧键才能删除。
            const retired = new Set(storedEdit(storage, key).versions.flatMap(version => version.replaces));
            for (const parent of parents) {
              if (retired.has(parent.id) && parseVersion(parent.storageKey, storage.getItem(parent.storageKey))?.id === parent.id) {
                storage.removeItem(parent.storageKey);
              }
            }
          } catch {}
        };
        if (lockEdits) void lockEdits(retire).catch(() => {});
        else retire();
      }
      return result;
    }

    function recoverQuota(key, text, failure, isCurrent, {allowGrowth = false} = {}) {
      const base = opened.get(key);
      if (!lockEdits || !base || (!allowGrowth && text.length >= base.text.length)) return;
      return lockEdits(() => {
        if (!isCurrent() || opened.get(key) !== base) return failure;
        const retry = save(key, text);
        if (!retry.quota) return retry;

        const storageKey = base.storageKey ?? key;
        const previous = getStorage().getItem(storageKey);
        if (previous === null || (base.id ? parseVersion(storageKey, previous)?.id !== base.id : previous !== base.text)) {
          return retry;
        }
        // 原子替换旧键，并换一个版本编号。其他页面保存旧底稿时只会淘汰旧编号。
        const id = newId(), savedAt = Math.max(now(), base.savedAt + 1), replaces = base.replaces;
        const encoded = JSON.stringify({text, savedAt, replaces, revision:id});
        const result = writeValue(storageKey, storageKey === key ? LEGACY_RECORD_PREFIX + encoded : encoded);
        if (result.ok) opened.set(key, {id, text, savedAt, replaces, storageKey});
        return result;
      }).catch(() => failure);
    }

    function select(key, id) {
      const chosen = read(key).versions.find(version => version.id === id);
      if (!chosen) return null;
      opened.set(key, chosen);
      return chosen;
    }

    function makeCurrent(key, id) {
      const {current, versions} = read(key);
      const chosen = versions.find(version => version.id === id);
      if (!chosen) return {ok:false, msg:'这个版本已更新，请重新选择'};
      if (current.id === id) {
        opened.set(key, chosen);
        return {ok:true};
      }
      return save(key, chosen.text, {selectedVersion:chosen});
    }

    return { read, open, save, recoverQuota, select, makeCurrent, current: key => opened.get(key) || null };
  }

  const api = { isEditKey, versionBase, versionKey, parseVersion, storageKeys, groupVersionKeys, readEdit, createEditStore };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJEditVersions = api;
})();
