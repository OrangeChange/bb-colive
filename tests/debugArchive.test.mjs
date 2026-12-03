import test from "node:test";
import assert from "node:assert/strict";
import { executeArchiveTransaction } from "../src/archive/archiveTransaction.ts";
test("test archive writes select the test database in the native transaction bridge", async () => {
  const calls = [];
  globalThis.window = {
    __TAURI_INTERNALS__: {
      invoke: async (command, args) => {
        calls.push({ command, args });
        return [];
      },
    },
  };
  try {
    await executeArchiveTransaction(
      [{ sql: "SELECT $1", values: [undefined] }],
      true,
    );
    assert.equal(calls[0].command, "execute_archive_transaction");
    assert.equal(calls[0].args.debug, true);
    assert.deepEqual(calls[0].args.statements[0].values, [null]);
    await executeArchiveTransaction([{ sql: "SELECT 1", values: [] }]);
    assert.equal(calls[1].args.debug, false);
  } finally {
    delete globalThis.window;
  }
});
