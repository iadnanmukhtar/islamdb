import assert from "node:assert/strict";
import test from "node:test";
import { notebookPreferences } from "../client/src/features/notebook/notebook-preferences.js";

test("Notebook keeps existing colors and defaults for settings saved before the app controls", () => {
  assert.deepEqual(notebookPreferences({theme:"Sage"}), {
    theme:"sage", textSize:100, lineNumbers:true, reopenLast:true,
  });
  assert.deepEqual(notebookPreferences({theme:"unknown",textSize:800,lineNumbers:"false"}), notebookPreferences());
  assert.deepEqual(notebookPreferences({theme:"quiet",textSize:125,lineNumbers:false,reopenLast:false}), {
    theme:"quiet", textSize:125, lineNumbers:false, reopenLast:false,
  });
});
