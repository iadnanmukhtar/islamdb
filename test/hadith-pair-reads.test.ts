import assert from "node:assert/strict";
import test from "node:test";
import pairs from "../server/features/hadith/services/HadithBilingualPairs.js";

test("cold reader metadata reads avoid schema locks and only initialize a missing table", async () => {
  const calls: string[] = [];
  const labels = [{pair_type:"narrator", pair_key:"example", value_ar:"مثال", value_en:"Example"}];
  const select = async (sql: string) => {
    calls.push(sql.split(" ")[0]);
    return labels;
  };
  assert.deepEqual(await pairs.managed("narrator", select), labels);
  assert.deepEqual(calls, ["SELECT"]);
  const denied = Object.assign(Error("denied"), {code:"ER_TABLEACCESS_DENIED_ERROR"});
  await assert.rejects(pairs.managed("narrator", async sql => {
    assert.match(sql, /^SELECT/);
    throw denied;
  }), denied);
  calls.length = 0;
  assert.deepEqual(await pairs.managed("narrator", async sql => {
    const rows = await select(sql);
    if (calls.length === 1) throw Object.assign(Error("missing"), {code:"ER_NO_SUCH_TABLE"});
    return rows;
  }), labels);
  assert.deepEqual(calls, ["SELECT", "CREATE", "SELECT"]);
});
