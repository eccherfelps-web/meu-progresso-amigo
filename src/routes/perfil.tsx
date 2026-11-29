import { validateNutrition } from "@/lib/hlt/nutrition";
import { CloudAccount } from "@/components/hlt/CloudAccount";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Card, PageHeader } from "@/components/hlt/Shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useLocalStorage, KEYS, exportAll, importAll, resetAll } from "@/lib/hlt/storage";
import { DEFAULT_PROFILE } from "@/lib/hlt/defaults";
import type { Profile } from "@/lib/hlt/types";
import { dailyMacros, tdee } from "@/lib/hlt/calc";
import { toast } from "sonner";
import { Slider } from "@/components/ui/slider";
import { playAlert, unlockAudio, SOUND_OPTIONS, type AlertSound } from "@/lib/hlt/sound";
import { Volume2 } from "lucide-react";
import { Download, Upload, Trash2, Cloud, RefreshCw } from "lucide-react";
import { syncNow, onSyncState, getLastSyncError, type SyncState } from "@/lib/hlt/sync";
import { remoteEnabled } from "@/lib/hlt/supabase";
import { getBackupMeta, runBackup, type BackupMeta } from "@/lib/hlt/autoBackup";
import { HardDriveDownload } from "lucide-react";

export const Route = createFileRoute("/perfil")({
  head: () => ({ meta: [{ title: "Perfil & Configurações" }] }),
  component: PerfilPage,
});

function PerfilPage() {
  const [profile, setProfile, hydrated] = useLocalStorage<Profile>(KEYS.profile, DEFAULT_PROFILE);
  const [form, setForm] = useState<Profile>(profile);

  // CORREÇÃO CRÍTICA: o formulário era preenchido com os padrões ANTES dos
  // dados salvos carregarem do banco e nunca era re-semeado — a página exibia
  // os padrões e, ao salvar, sobrescrevia os dados reais do usuário.
  const seeded = useRef(false);
  useEffect(() => {
    if (hydrated && !seeded.current) {
      setForm(profile);
      seeded.current = true;
    }
  }, [hydrated, profile]);

  const save = () => {
    if (!hydrated) return;
    const error = validateNutrition(form);
    if (error) {
      toast.error(error);
      return;
    }
    setProfile((prev) => ({
      ...prev,
      ...form,
      nutrition: prev.nutrition
        ? {
            ...prev.nutrition,
            adjustment_percent:
              form.goal_type === prev.goal_type
                ? prev.nutrition.adjustment_percent
                : form.goal_type === "cut"
                  ? -5
                  : form.goal_type === "clean_bulk"
                    ? 5
                    : 0,
          }
        : undefined,
    }));
    toast.success("Metas atualizadas!");
  };

  const macros = dailyMacros(form);

  return (
    <div className="p-4 md:p-8 max-w-3xl mx-auto">
      <PageHeader title="Perfil & Configurações" />

      <Card className="mb-4 space-y-3">
        <h3 className="font-semibold">Dados pessoais</h3>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nome">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Idade">
            <Input
              type="number"
              value={form.age}
              onChange={(e) => setForm({ ...form, age: +e.target.value })}
            />
          </Field>
          <Field label="Altura (cm)">
            <Input
              type="number"
              value={form.height_cm}
              onChange={(e) => setForm({ ...form, height_cm: +e.target.value })}
            />
          </Field>
          <Field label="Peso atual (kg)">
            <Input
              type="text"
              inputMode="decimal"
              value={form.weight_current_kg}
              onChange={(e) =>
                setForm({
                  ...form,
                  weight_current_kg: +e.target.value.replace(",", ".") || 0,
                })
              }
            />
          </Field>
          <Field label="Peso meta (kg)">
            <Input
              type="text"
              inputMode="decimal"
              value={form.weight_goal_kg}
              onChange={(e) =>
                setForm({ ...form, weight_goal_kg: +e.target.value.replace(",", ".") || 0 })
              }
            />
          </Field>
          <Field label="Meta de gordura legada (g)">
            <Input
              type="number"
              value={form.fat_daily_limit_g}
              onChange={(e) => setForm({ ...form, fat_daily_limit_g: +e.target.value })}
            />
          </Field>
          <Field label="Objetivo">
            <Select
              value={form.goal_type}
              onValueChange={(v: Profile["goal_type"]) => setForm({ ...form, goal_type: v })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="clean_bulk">Clean Bulk</SelectItem>
                <SelectItem value="cut">Cut</SelectItem>
                <SelectItem value="maintain">Manutenção</SelectItem>
                <SelectItem value="recomp">Recomposição</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Nível de atividade">
            <Select
              value={form.activity_level}
              onValueChange={(v: Profile["activity_level"]) =>
                setForm({ ...form, activity_level: v })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="sedentary">Sedentário</SelectItem>
                <SelectItem value="light">Leve</SelectItem>
                <SelectItem value="moderate">Moderado</SelectItem>
                <SelectItem value="active">Ativo</SelectItem>
                <SelectItem value="very_active">Muito ativo (5x+ por semana)</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        </div>
        <div className="rounded-lg bg-muted/50 p-3 text-xs">
          <strong>Pré-visualização:</strong> TDEE {tdee(form)} kcal · Meta {macros.kcal} kcal · P{" "}
          {macros.protein_g}g · C {macros.carbs_g}g · G {macros.fat_g}g
        </div>
        <Button onClick={save} className="w-full" disabled={!hydrated}>
          {hydrated ? "Salvar e recalcular" : "Carregando dados salvos…"}
        </Button>
      </Card>

      <Card className="mb-4 flex items-center justify-between">
        <div>
          <div className="font-semibold">Tema escuro</div>
          <div className="text-xs text-muted-foreground">Alternar entre claro e escuro</div>
        </div>
        <Switch
          disabled={!hydrated}
          checked={form.theme !== "light"}
          onCheckedChange={(c) => {
            const t = c ? "dark" : "light";
            setForm({ ...form, theme: t });
            setProfile({ ...form, theme: t });
          }}
        />
      </Card>

      <Card className="mb-4 space-y-2">
        <h3 className="font-semibold">Backup & dados</h3>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              const blob = new Blob([await exportAll()], { type: "application/json" });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = `hlt-backup-${new Date().toISOString().slice(0, 10)}.json`;
              a.click();
              URL.revokeObjectURL(url);
            }}
          >
            <Download className="size-4 mr-1" /> Exportar JSON
          </Button>
          <label className="inline-flex">
            <input
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                f.text().then(async (t) => {
                  try {
                    await importAll(t);
                    toast.success("Dados importados!");
                    setTimeout(() => location.reload(), 600);
                  } catch {
                    toast.error("Arquivo inválido");
                  }
                });
              }}
            />
            <Button variant="outline" size="sm" asChild>
              <span>
                <Upload className="size-4 mr-1" /> Importar JSON
              </span>
            </Button>
          </label>
          <Button
            variant="outline"
            size="sm"
            className="text-danger"
            onClick={() => {
              if (!confirm("Tem certeza? Isso apaga TODOS os dados.")) return;
              if (!confirm("Confirme novamente: apagar tudo?")) return;
              void resetAll().then(() => {
                toast.success("Tudo apagado");
                setTimeout(() => location.reload(), 600);
              });
            }}
          >
            <Trash2 className="size-4 mr-1" /> Resetar tudo
          </Button>
        </div>
      </Card>

      <SoundCard />

      <CloudAccount />
      <SyncCard />

      <BackupCard />

      <Card>
        <h3 className="font-semibold mb-2">Sobre</h3>
        <div className="text-xs text-muted-foreground space-y-1">
          <div>Projeto Garou · v2.0</div>
          <div>
            Offline-first: tudo é salvo no aparelho (IndexedDB) na hora e sincroniza com a nuvem
            quando configurada.
          </div>
        </div>
      </Card>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="label-up block mb-1">{label}</label>
      {children}
    </div>
  );
}

function SyncCard() {
  const [state, setState] = useState<SyncState>("disabled");
  useEffect(() => onSyncState(setState), []);
  const enabled = remoteEnabled();
  const label =
    state === "syncing"
      ? "Sincronizando…"
      : state === "idle"
        ? "Sincronizado com a nuvem"
        : state === "error"
          ? `Erro: ${getLastSyncError() ?? "falha na última sincronização"}`
          : state === "offline"
            ? "Offline — sincroniza quando a conexão voltar"
            : "Entre na conta e vincule os dados locais";
  return (
    <Card className="mb-4 space-y-2">
      <h3 className="font-semibold flex items-center gap-2">
        <Cloud className="size-4" /> Sincronização
      </h3>
      <div className="text-xs text-muted-foreground">{label}</div>
      {enabled ? (
        <Button
          variant="outline"
          size="sm"
          onClick={() => void syncNow()}
          disabled={state === "syncing"}
        >
          <RefreshCw className="size-4 mr-1" /> Sincronizar agora
        </Button>
      ) : (
        <div className="text-xs text-muted-foreground">
          Para ativar: crie um projeto gratuito no Supabase, rode o <code>supabase/schema.sql</code>{" "}
          e defina
          <code> VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> no ambiente. Veja
          MIGRACAO.md.
        </div>
      )}
    </Card>
  );
}

function SoundCard() {
  const [profile, setProfile, hydrated] = useLocalStorage<Profile>(KEYS.profile, DEFAULT_PROFILE);
  const enabled = profile.rest_sound_enabled !== false;
  const type: AlertSound = profile.rest_sound_type ?? "beep";
  const vol = profile.rest_sound_volume ?? 0.7;
  const patch = (p: Partial<Profile>) => {
    if (!hydrated) return;
    setProfile({ ...profile, ...p });
  };
  return (
    <Card className="mb-4 space-y-3">
      <h3 className="font-semibold flex items-center gap-2">
        <Volume2 className="size-4" /> Alerta de fim do descanso
      </h3>
      <div className="flex items-center justify-between">
        <span className="text-sm">Som ao terminar o descanso</span>
        <Switch
          disabled={!hydrated}
          checked={enabled}
          onCheckedChange={(c) => patch({ rest_sound_enabled: c })}
        />
      </div>
      {enabled && (
        <>
          <div className="grid grid-cols-2 gap-2 items-end">
            <div>
              <label className="text-[11px] text-muted-foreground block mb-1">Som</label>
              <Select value={type} onValueChange={(v: AlertSound) => patch({ rest_sound_type: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SOUND_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              variant="outline"
              onClick={() => {
                unlockAudio();
                playAlert(type, vol);
              }}
            >
              🔊 Testar som
            </Button>
          </div>
          <div>
            <label className="text-[11px] text-muted-foreground block mb-1">
              Volume · {Math.round(vol * 100)}%
            </label>
            <Slider
              value={[Math.round(vol * 100)]}
              min={10}
              max={100}
              step={5}
              onValueChange={([v]) => patch({ rest_sound_volume: v / 100 })}
            />
          </div>
          <div className="text-[11px] text-muted-foreground">
            O som funciona com a aba em segundo plano após o primeiro toque em "Concluir série"
            (alguns celulares limitam áudio com a tela bloqueada).
          </div>
        </>
      )}
    </Card>
  );
}

function BackupCard() {
  const [meta, setMeta] = useState<BackupMeta | null>(null);
  const [busy, setBusy] = useState(false);
  const enabled = remoteEnabled();

  useEffect(() => {
    void getBackupMeta().then(setMeta);
  }, []);

  const backupNow = async () => {
    setBusy(true);
    const res = await runBackup(true);
    setBusy(false);
    if (res.ok) {
      toast.success("Backup enviado para a nuvem!");
      void getBackupMeta().then(setMeta);
    } else if (res.reason === "offline") {
      toast.error("Backup requer a nuvem configurada e conexão.");
    } else {
      toast.error("Falha no backup: " + (res.reason ?? "erro"));
    }
  };

  const last = meta?.lastAt ? new Date(meta.lastAt) : null;

  return (
    <Card className="mb-4 space-y-2">
      <h3 className="font-semibold flex items-center gap-2">
        <HardDriveDownload className="size-4" /> Backup automático
      </h3>
      <div className="text-xs text-muted-foreground">
        {enabled
          ? last
            ? `Último backup: ${last.toLocaleDateString("pt-BR")} às ${last.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · ${meta?.history.length ?? 0} cópias guardadas`
            : "Nenhum backup ainda — o primeiro acontece automaticamente em segundo plano."
          : "Requer a nuvem (Supabase) configurada. Cria cópias semanais rotativas no Storage."}
      </div>
      {enabled && (
        <Button variant="outline" size="sm" onClick={backupNow} disabled={busy}>
          <HardDriveDownload className="size-4 mr-1" /> {busy ? "Enviando…" : "Fazer backup agora"}
        </Button>
      )}
      {enabled && (
        <div className="text-[11px] text-muted-foreground">
          Automático a cada 7 dias · lista as 10 cópias mais recentes; não apaga as anteriores.
          Requer o bucket
          <code> garou-backups</code> no Supabase Storage.
        </div>
      )}
    </Card>
  );
}
