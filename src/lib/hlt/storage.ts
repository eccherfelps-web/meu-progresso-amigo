import { validateBackup } from "./backupValidation";
import { toast } from "sonner";
// Camada de armazenamento reativa.
// A API é a mesma da versão anterior (useLocalStorage / exportAll / importAll /
// resetAll), então as páginas não mudam — mas por baixo os dados agora vivem
// no IndexedDB (permanente, sem limite de 5 MB) com flag de sincronização.
// Dados antigos do localStorage são migrados automaticamente na primeira carga.
import { useCallback, useEffect, useState } from "react";
import { kvGetRow, kvWrite, kvAllData, kvReset, getDb, preserveSnapshot } from "./db";

export const KEYS = {
  runs: "hlt_runs",
  sleep: "hlt_sleep",
  activityPlan: "hlt_activity_plan",
  profile: "hlt_profile",
  exercises: "hlt_exercises",
  sessions: "hlt_workout_sessions",
  weights: "hlt_weight_logs",
  foods: "hlt_food_logs",
  hydration: "hlt_hydration_logs",
  assessment: "hlt_assessment",
  measures: "hlt_body_measures",
  achievements: "hlt_achievements",
  schedule: "hlt_week_schedule",
  goals: "hlt_meso_goals",
  plans: "hlt_workout_plans",
  activeWorkout: "hlt_active_workout",
  backupMeta: "hlt_backup_meta",
} as const;

// cache compartilhado: componentes diferentes lendo a mesma chave
// permanecem em sincronia (melhoria sobre a versão anterior)
const cache = new Map<string, unknown>();
const subs = new Map<string, Set<() => void>>();
function notify(key: string) {
  subs.get(key)?.forEach((fn) => fn());
}
function subscribe(key: string, fn: () => void) {
  if (!subs.has(key)) subs.set(key, new Set());
  subs.get(key)!.add(fn);
  return () => {
    subs.get(key)!.delete(fn);
  };
}

async function ensureLoaded<T>(key: string, fallback: T): Promise<void> {
  if (cache.has(key)) return;
  const row = await kvGetRow(key);
  if (!cache.has(key)) cache.set(key, row === undefined ? fallback : (row.value as T));
}

/** Escrita programática (fora de componentes) — marca dirty e agenda sync. */
let writes: Promise<unknown> = Promise.resolve();
export function writeStore<T>(key: string, v: T | ((prev: T) => T), fallback: T): Promise<T> {
  const operation = writes
    .catch(() => {})
    .then(async () => {
      await ensureLoaded(key, fallback);
      const prev = cache.get(key) as T;
      const next = typeof v === "function" ? (v as (p: T) => T)(prev) : v;
      await kvWrite(key, next);
      cache.set(key, next);
      notify(key);
      void import("./sync").then((m) => m.scheduleSync());
      return next;
    });
  writes = operation;
  return operation;
}
export async function flushWrites() {
  await writes;
}

/** Aplicação de valor vindo do servidor (não marca dirty). */
export async function applyRemote(key: string, value: unknown, updated_at: string, force = false) {
  await flushWrites();
  const db = getDb()!;
  await db.transaction("rw", db.kv, async () => {
    const local = await db.kv.get(key);
    if (local?.dirty && !force) throw new Error("Edição local pendente; sincronize novamente.");
    await db.kv.put({ key, value, updated_at, dirty: 0 });
  });
  cache.set(key, value);
  notify(key);
}

export function useLocalStorage<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(initial);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let alive = true;
    const pull = () => {
      if (alive && cache.has(key)) setValue(cache.get(key) as T);
    };
    const unsub = subscribe(key, pull);
    void ensureLoaded(key, initial)
      .then(() => {
        if (alive) {
          pull();
          setHydrated(true);
        }
      })
      .catch(() =>
        toast.error("Não foi possível carregar os dados locais. Nenhum dado foi substituído."),
      );
    return () => {
      alive = false;
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const update = useCallback(
    (v: T | ((prev: T) => T)) => {
      if (!cache.has(key)) {
        toast.error("Aguarde o carregamento dos dados salvos.");
        return;
      }
      void writeStore<T>(key, v, initial).catch(() =>
        toast.error("Não foi possível salvar. Verifique o armazenamento e tente novamente."),
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );

  return [value, update, hydrated] as const;
}

// ── backup ──
export async function exportAll(): Promise<string> {
  await flushWrites();
  return JSON.stringify(
    {
      app: "garou",
      version: 2,
      at: new Date().toISOString(),
      data: await kvAllData(),
      photos: (await getDb()?.photos.toArray()) ?? [],
    },
    null,
    2,
  );
}
export async function importAll(json: string) {
  await flushWrites();
  const parsed = JSON.parse(json);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new Error("Backup inválido");
  const data = parsed.data ?? parsed;
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Dados inválidos");
  validateBackup(data);
  const entries = Object.entries(data).filter(([k]) =>
    Object.values(KEYS).includes(k as (typeof KEYS)[keyof typeof KEYS]),
  );
  if (!entries.length) throw new Error("Backup sem registros reconhecidos");
  for (const [k, v] of entries) {
    if (
      k === KEYS.profile &&
      (!v || typeof v !== "object" || !Number.isFinite((v as any).weight_current_kg))
    )
      throw new Error("Perfil inválido");
    if (
      [
        KEYS.foods,
        KEYS.sessions,
        KEYS.weights,
        KEYS.hydration,
        KEYS.runs,
        KEYS.sleep,
        KEYS.exercises,
        KEYS.plans,
        KEYS.goals,
        KEYS.measures,
        KEYS.schedule,
        KEYS.achievements,
        KEYS.activityPlan,
      ].includes(k as any) &&
      !Array.isArray(v)
    )
      throw new Error(`Lista inválida: ${k}`);
  }
  const photos = parsed.photos ?? [];
  if (
    !Array.isArray(photos) ||
    photos.some(
      (p) =>
        !p ||
        typeof p.id !== "string" ||
        typeof p.dataUrl !== "string" ||
        !/^data:image\/(jpeg|png|webp);base64,/.test(p.dataUrl),
    )
  )
    throw new Error("Fotos inválidas");
  await preserveSnapshot("Antes de importar backup");
  const db = getDb()!;
  await db.transaction("rw", db.kv, db.photos, async () => {
    for (const [key, value] of entries)
      await db.kv.put({ key, value, dirty: 1, updated_at: new Date().toISOString() });
    if (photos.length) await db.photos.bulkPut(photos);
  });
  for (const [k, v] of entries) {
    cache.set(k, v);
    notify(k);
  }
  void import("./sync").then((m) => m.scheduleSync());
}
export async function downloadRecoverySnapshot() {
  const rows = (await getDb()?.kv.toArray()) ?? [];
  const snapshot = rows
    .filter((r) => r.key.startsWith("__snapshot:"))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  if (!snapshot) throw new Error("Nenhuma cópia de recuperação disponível.");
  return JSON.stringify(snapshot.value, null, 2);
}
export async function resetAll() {
  await kvReset();
  cache.clear();
}
