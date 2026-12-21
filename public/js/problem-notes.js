(() => {
  'use strict';

  const noteKey = id => 'note-' + id;

  function createNoteStore({ readValue, writeValue, recoverQuota, onSave, schedule = setTimeout, cancel = clearTimeout }) {
    const pending = new Map();

    function read(id) {
      const saved = readValue(noteKey(id));
      const note = pending.get(id);
      return { text: note ? note.text : saved, saved, pending: !!note };
    }

    function flush(id) {
      const note = pending.get(id);
      if (!note) return;
      if (note.recovery) return note.recovery;
      if (note.timer !== null) {
        cancel(note.timer);
        note.timer = null;
      }
      const key = noteKey(id);
      const isCurrent = () => pending.get(id) === note;
      const finish = result => {
        if (isCurrent()) {
          note.recovery = null;
          if (result.ok) pending.delete(id);
          onSave(id, note.text, result);
        }
        return result;
      };
      const result = writeValue(key, note.text);
      if (result.quota && recoverQuota) {
        const recovery = recoverQuota(key, note.text, result, isCurrent);
        if (recovery) {
          note.recovery = recovery.then(finish, () => finish(result));
          return note.recovery;
        }
      }
      return finish(result);
    }

    function stage(id, text) {
      const previous = pending.get(id);
      if (previous?.timer != null) cancel(previous.timer);
      const note = { text, timer: null };
      pending.set(id, note);
      note.timer = schedule(() => {
        if (pending.get(id) === note && note.timer !== null) flush(id);
      }, 400);
    }

    function flushAll() {
      for (const id of pending.keys()) flush(id);
    }

    return { read, stage, flush, flushAll, get pendingCount() { return pending.size; } };
  }

  const api = { createNoteStore };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.OJProblemNotes = api;
})();
