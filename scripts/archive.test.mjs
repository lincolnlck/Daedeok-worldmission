import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function iterator(values) {
  let index = 0;
  return { hasNext: () => index < values.length, next: () => values[index++] };
}
function file(name, time, type = "image/jpeg") {
  return {
    getId: () => name,
    getName: () => name,
    getMimeType: () => type,
    getDateCreated: () => new Date(time),
    getLastUpdated: () => new Date(9000),
  };
}
test("archive is separate, optional and refreshed on demand", () => {
  const current = [file("current", 1000), file("text", 4000, "text/plain")];
  const past = [file("old", 2000)];
  let reads = 0;
  const children = ["Past", "PAST", "past", "other"].map((name) => ({
    getName: () => name,
    getFiles: () => iterator(name === "Past" ? past : [file(name, 2000)]),
  }));
  const folder = {
    getParents: () => iterator([{ getId: () => "FOLDER_ID_PLACEHOLDER" }]),
    getFiles: () => iterator(current),
    getFolders: () => {
      reads++;
      return iterator(children);
    },
  };
  const cache = new Map();
  const context = vm.createContext({
    CacheService: {
      getScriptCache: () => ({
        get: (k) => cache.get(k),
        put: (k, v) => cache.set(k, v),
      }),
    },
    DriveApp: { getFolderById: () => folder },
    Utilities: {
      formatDate: (d) => d.toISOString(),
      newBlob: (s) => ({ getBytes: () => s }),
    },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (s) => ({ setMimeType: () => JSON.parse(s) }),
    },
  });
  vm.runInContext(
    readFileSync(
      new URL("./mission_prayer_app_Code.gs", import.meta.url),
      "utf8",
    ),
    context,
  );
  const load = (action, refresh = "0") =>
    context
      .doGet({ parameter: { action, folderId: "test", refresh } })
      .images.map((i) => i.name);
  assert.deepEqual(load("images"), ["current"]);
  assert.equal(context.getFolderUpdateInfo_(folder).updatedAtMs, 1000);
  assert.equal(reads, 0);
  assert.deepEqual(load("pastImages"), ["old", "PAST", "past"]);
  past.push(current.shift());
  assert.equal(context.getFolderUpdateInfo_(folder).updatedAtMs, 0);
  assert.deepEqual(load("images", "1"), []);
  assert.deepEqual(load("pastImages", "1"), ["old", "current", "PAST", "past"]);
  children.length = 0;
  assert.deepEqual(load("pastImages", "1"), []);
});
