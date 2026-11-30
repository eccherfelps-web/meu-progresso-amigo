import { validateBackup } from "./backupValidation";
import {
  getDb,
  kvAllData,
  kvGetRow,
  kvWrite,
  kvMarkClean,
  preserveSnapshot,
  type KvRow,
} from "./db";
import { getSupabase, cloudUser, remoteEnabled } from "./supabase";
import { applyRemote, flushWrites } from "./storage";
export type SyncState = "disabled" | "offline" | "idle" | "syncing" | "error";
let state: SyncState = "disabled",
  lastError: string | null = null,
  running = false;
const listeners = new Set<(s: SyncState) => void>();
function setState(s: SyncState) {
  state = s;
  listeners.forEach((fn) => fn(s));
}
export const getSyncState = () => state;
export const getLastSyncError = () => lastError;
export function onSyncState(fn: (s: SyncState) => void) {
  listeners.add(fn);
  fn(state);
  return () => {
    listeners.delete(fn);
  };
}
export interface Conflict {
  key: string;
  local: unknown;
  remote: unknown;
  revision: number;
  updated_at: string;
}
export async function conflicts(): Promise<Conflict[]> {
  const rows = (await getDb()?.kv.toArray()) ?? [];
  return rows.filter((r) => r.key.startsWith("__conflict:")).map((r) => r.value as Conflict);
}
export async function bindCloudAccount() {
  const user = await cloudUser();
  if (!user) throw new Error("Entre na sua conta.");
  const owner = await kvGetRow("__cloudOwner");
  if (owner && owner.value !== user.id)
    throw new Error("Este navegador está vinculado a outra conta. Use outro perfil de navegador.");
  await flushWrites();
  await preserveSnapshot("Antes de vincular conta");
  await kvWrite("__cloudOwner", user.id, { clean: true });
  await syncNow();
}
export async function resolveConflict(key: string, choice: "local" | "remote") {
  const user = await cloudUser();
  if (!user || (await kvGetRow("__cloudOwner"))?.value !== user.id)
    throw new Error("Conta não vinculada.");
  const c = (await kvGetRow("__conflict:" + key))?.value as Conflict | undefined;
  if (!c) return;
  await flushWrites();
  await preserveSnapshot("Antes de resolver conflito");
  await kvWrite("__revision:" + key, c.revision, { clean: true });
  if (choice === "remote") {
    validateBackup({ [key]: c.remote });
    await applyRemote(key, c.remote, c.updated_at, true);
  } else {
    const current = await kvGetRow(key);
    await kvWrite(key, current?.value ?? c.local);
  }
  await getDb()?.kv.delete("__conflict:" + key);
  await syncNow();
}

// PostgreSQL JSONB may return object keys in a different order from IndexedDB.
function comparableJson(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return item;
    const record = item as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map((key) => [key, record[key]]));
  });
}

export async function syncNow() {
  if (typeof window === "undefined" || running) return;
  if (!remoteEnabled()) {
    setState("disabled");
    return;
  }
  if (!navigator.onLine) {
    setState("offline");
    return;
  }
  running = true;
  setState("syncing");
  try {
    await flushWrites();
    const user = await cloudUser();
    if (!user || (await kvGetRow("__cloudOwner"))?.value !== user.id) {
      setState("disabled");
      return;
    }
    const sb = getSupabase()!;
    const remote = new Map<
      string,
      { key: string; value: unknown; revision: number; updated_at: string }
    >();
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await sb
        .from("garou_kv")
        .select("key,value,revision,updated_at")
        .eq("user_id", user.id)
        .order("key")
        .range(offset, offset + 499);
      if (error) throw error;
      for (const row of data ?? []) remote.set(row.key, row);
      if (!data || data.length < 500) break;
    }
    const localData = await kvAllData();
    let snapshotSaved = false;
    for (const key of new Set([...Object.keys(localData), ...remote.keys()])) {
      if (!key.startsWith("hlt_") || key === "hlt_backup_meta" || key === "hlt_food_cache")
        continue;
      const local = await kvGetRow(key),
        other = remote.get(key),
        base = Number((await kvGetRow("__revision:" + key))?.value ?? 0);
      const same =
        !!local && !!other && comparableJson(local.value) === comparableJson(other.value);
      if (same) {
        await getDb()?.kv.delete("__conflict:" + key);
        await kvMarkClean([local!]);
        await kvWrite("__revision:" + key, other!.revision, { clean: true });
        continue;
      }
      if (other && local && ((local.dirty && other.revision !== base) || base === 0)) {
        await kvWrite(
          "__conflict:" + key,
          {
            key,
            local: local.value,
            remote: other.value,
            revision: other.revision,
            updated_at: other.updated_at,
          },
          { clean: true },
        );
        continue;
      }
      if (local && (local.dirty || !other)) {
        const { data, error } = await sb.rpc("garou_put", {
          p_user_id: user.id,
          p_key: key,
          p_value: local.value,
          p_expected_revision: base,
        });
        if (error) throw error;
        if (!data?.ok) {
          lastError = "Dados mudaram na nuvem. Sincronize novamente para revisar o conflito.";
          setState("error");
          continue;
        }
        await kvWrite("__revision:" + key, data.revision, { clean: true });
        await kvMarkClean([local]);
      } else if (other && (!local || other.revision > base)) {
        if (!snapshotSaved) {
          await preserveSnapshot("Antes de receber dados da nuvem");
          snapshotSaved = true;
        }
        // Reject remote application if a local edit arrived during the network request.
        validateBackup({ [key]: other.value });
        await applyRemote(key, other.value, other.updated_at);
        await kvWrite("__revision:" + key, other.revision, { clean: true });
      }
    }
    const pending = await conflicts();
    if (pending.length) {
      lastError = `${pending.length} conflito(s). Revise as duas versões no Perfil.`;
      setState("error");
    } else if (state !== "error") {
      lastError = null;
      setState("idle");
    }
  } catch (e) {
    lastError =
      e instanceof Error
        ? e.message
        : typeof e === "object" && e && "message" in e
          ? String(e.message)
          : String(e);
    setState("error");
  } finally {
    running = false;
  }
}
let timer: ReturnType<typeof setTimeout> | null = null;
export function scheduleSync() {
  if (typeof window === "undefined" || !remoteEnabled()) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), 4000);
}
let started = false;
export function startAutoSync() {
  if (typeof window === "undefined" || started) return;
  started = true;
  window.addEventListener("online", () => void syncNow());
  setInterval(() => void syncNow(), 180000);
  getSupabase()?.auth.onAuthStateChange(() => {
    setTimeout(() => void syncNow(), 0);
  });
  void syncNow();
}
