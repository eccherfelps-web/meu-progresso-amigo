import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
const map = new Map<string, string>();
(globalThis as any).window = {
  localStorage: {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => map.set(k, v),
    removeItem: (k: string) => map.delete(k),
  },
  addEventListener: () => {},
};
const { getDb, ensureMigrated, kvWrite, kvMarkClean, kvGetRow } = await import("../src/lib/hlt/db");
const { writeStore, exportAll, importAll, applyRemote } = await import("../src/lib/hlt/storage");
test("migration, persistence and recovery preserve pre-existing data", async () => {
  const db = getDb()!;
  map.set("hlt_profile", JSON.stringify({ weight_current_kg: 50 }));
  map.set("hlt_workout_plans", JSON.stringify([{ id: "old-plan" }]));
  await db.kv.put({
    key: "hlt_profile",
    value: { weight_current_kg: 70 },
    dirty: 1,
    updated_at: "2026-01-01",
  });
  await db.kv.put({ key: "__migrated", value: true, dirty: 0, updated_at: "2026-01-01" });
  await ensureMigrated();
  assert.deepEqual((await kvGetRow("hlt_profile"))?.value, { weight_current_kg: 70 });
  assert.deepEqual((await kvGetRow("hlt_workout_plans"))?.value, [{ id: "old-plan" }]);
  await kvWrite("hlt_runs", [{ id: "saved" }]);
  await Promise.all([
    writeStore<any[]>("hlt_runs", (p) => [...p, { id: "one" }], []),
    writeStore<any[]>("hlt_runs", (p) => [...p, { id: "two" }], []),
  ]);
  assert.equal(((await kvGetRow("hlt_runs"))?.value as any[]).length, 3);
  const sent = (await kvGetRow("hlt_runs"))!;
  await kvWrite("hlt_runs", [{ id: "new-edit" }], { updated_at: sent.updated_at });
  await kvMarkClean([sent]);
  assert.equal((await kvGetRow("hlt_runs"))?.dirty, 1);
  await assert.rejects(() => applyRemote("hlt_runs", [{ id: "remote" }], "2026-12-01"));
  assert.deepEqual((await kvGetRow("hlt_runs"))?.value, [{ id: "new-edit" }]);
  await db.photos.put({
    id: "photo",
    date: "2026-11-29",
    angle: "frontal",
    dataUrl: "data:image/jpeg;base64,YQ==",
    created_at: "2026-11-29",
  });
  const backup = await exportAll();
  assert.equal(JSON.parse(backup).photos.length, 1);
  await importAll(
    JSON.stringify({
      app: "healthy-life",
      data: {
        hlt_runs: [{ id: "restored", date: "2026-11-29", distance_km: 5, duration_min: 30 }],
      },
    }),
  );
  assert.deepEqual((await kvGetRow("hlt_runs"))?.value, [
    { id: "restored", date: "2026-11-29", distance_km: 5, duration_min: 30 },
  ]);
  assert.equal(await db.photos.count(), 1);
  const snapshot = (await db.kv.toArray()).find(
    (r) =>
      r.key.startsWith("__snapshot:") && (r.value as any).reason === "Antes de importar backup",
  );
  assert.deepEqual((snapshot?.value as any).data.hlt_runs, [{ id: "new-edit" }]);
  await assert.rejects(() => importAll('{"hlt_runs": "bad"}'));
  assert.deepEqual((await kvGetRow("hlt_runs"))?.value, [
    { id: "restored", date: "2026-11-29", distance_km: 5, duration_min: 30 },
  ]);
  await db.delete();
});
