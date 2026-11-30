import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { Card, PageHeader } from "@/components/hlt/Shell";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useLocalStorage, KEYS } from "@/lib/hlt/storage";
import {
  DEFAULT_EXERCISES,
  DEFAULT_SCHEDULE,
  daysFromSchedule,
  exercisesForDay,
  GROUP_LABEL_SHORT,
} from "@/lib/hlt/defaults";
import type {
  Exercise,
  MuscleGroup,
  SessionExercise,
  WeekSchedule,
  WorkoutSession,
  WorkoutSet,
} from "@/lib/hlt/types";
import { Timer, Check, SkipForward, Plus } from "lucide-react";
import { toast } from "sonner";
import { Pencil, ChevronLeft, Pause, Play, RotateCcw, BellRing } from "lucide-react";
import { playAlert, unlockAudio } from "@/lib/hlt/sound";
import { oneRepMax } from "@/lib/hlt/onerm";
import {
  compareToLast,
  suggestLoad,
  detectStagnation,
  normExerciseName,
} from "@/lib/hlt/progression";
import { TrendingUp, TrendingDown, Minus, Lightbulb, AlertTriangle } from "lucide-react";
import { DEFAULT_PROFILE } from "@/lib/hlt/defaults";
import type { Profile, WeightLog, ActiveWorkoutDraft } from "@/lib/hlt/types";
import { checkAchievements } from "@/lib/hlt/achievements";

export const Route = createFileRoute("/treino/ativo")({
  validateSearch: z.object({
    type: z.enum(["push", "pull", "legs"]).default("push"),
    day: z.number().int().min(0).max(6).optional(),
  }),
  head: () => ({ meta: [{ title: "Treino em andamento" }] }),
  component: TreinoAtivo,
});

// Wrapper: lê os parâmetros da URL e usa `key` para forçar um remount LIMPO
// do componente interno sempre que o treino mudar (type/day diferentes).
// Isso é necessário porque o TanStack Router reaproveita a instância do
// componente ao navegar dentro da mesma rota só trocando search params — sem
// a key, o estado local (order/logs/fase/rascunho já resolvido) do treino
// anterior vazaria para o treino novo em vez de reiniciar do zero.
function TreinoAtivo() {
  const { type, day } = Route.useSearch();
  return <TreinoAtivoInner key={`${type}-${day ?? "x"}`} type={type} day={day} />;
}

function TreinoAtivoInner({ type, day }: { type: MuscleGroup; day?: number }) {
  const navigate = useNavigate();
  const [exercises] = useLocalStorage<Exercise[]>(KEYS.exercises, DEFAULT_EXERCISES);
  const [sessions, setSessions] = useLocalStorage<WorkoutSession[]>(KEYS.sessions, []);
  const [schedule] = useLocalStorage<WeekSchedule>(KEYS.schedule, DEFAULT_SCHEDULE);
  const [profile] = useLocalStorage<Profile>(KEYS.profile, DEFAULT_PROFILE);
  const [weightLogs] = useLocalStorage<WeightLog[]>(KEYS.weights, []);
  const [draft, setDraft, draftHydrated] = useLocalStorage<ActiveWorkoutDraft | null>(
    KEYS.activeWorkout,
    null,
  );
  // peso corporal atual: último registro do histórico, ou o do perfil
  const currentBodyweight =
    [...weightLogs].sort((a, b) => b.date.localeCompare(a.date))[0]?.weight_kg ??
    profile.weight_current_kg;
  const dayInfo = useMemo(
    () => (day != null ? daysFromSchedule(schedule).find((d) => d.dow === day) : undefined),
    [schedule, day],
  );

  // exercícios adicionados avulsos durante ESTA sessão (não fazem parte do
  // plano do dia, mas foram escolhidos do banco ou de outro dia da semana)
  const [extraIds, setExtraIds] = useState<string[]>([]);
  const [addExOpen, setAddExOpen] = useState(false);

  const list = useMemo(() => {
    // Se veio de um dia do cronograma, usa TODOS os grupos daquele dia
    // (ex.: sábado = Legs + Push) respeitando o slot por ocorrência de grupo.
    const base = dayInfo
      ? exercisesForDay(exercises, dayInfo)
      : exercises.filter((e) => e.group === (type as MuscleGroup));
    if (extraIds.length === 0) return base;
    const baseIds = new Set(base.map((e) => e.id));
    const extras = extraIds
      .map((id) => exercises.find((e) => e.id === id))
      .filter((e): e is Exercise => e != null && !baseIds.has(e.id));
    return [...base, ...extras];
  }, [exercises, type, dayInfo, extraIds]);

  // opções do picker "Adicionar exercício": os da semana (mesmo grupo, outros
  // dias/planos) primeiro, depois o resto do banco — ambos sem duplicar nome
  // e sem repetir o que já está na sessão de hoje.
  const [addExQuery, setAddExQuery] = useState("");
  const weekOptions = useMemo(() => {
    const listIds = new Set(list.map((e) => e.id));
    const seen = new Set<string>();
    return exercises
      .filter((e) => e.group === (type as MuscleGroup) && !listIds.has(e.id))
      .filter((e) => {
        const key = normExerciseName(e.name);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [exercises, type, list]);
  const bankOptions = useMemo(() => {
    const excludeIds = new Set(list.map((e) => e.id));
    const seen = new Set(weekOptions.map((e) => normExerciseName(e.name)));
    return exercises
      .filter((e) => !excludeIds.has(e.id) && !weekOptions.some((w) => w.id === e.id))
      .filter((e) => {
        const key = normExerciseName(e.name);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [exercises, list, weekOptions]);
  const addExFilter = (e: Exercise) =>
    !addExQuery.trim() || e.name.toLowerCase().includes(addExQuery.trim().toLowerCase());

  const [phase, setPhase] = useState<"warmup" | "workout" | "done">("warmup");
  const [confirmFinish, setConfirmFinish] = useState(false); // finalizar no meio do treino
  const [confirmSave, setConfirmSave] = useState(false); // salvar na tela de resumo
  const [pendingRpe, setPendingRpe] = useState<number | null>(null); // RPE da série recém-registrada
  const [warmupLeft, setWarmupLeft] = useState(300);
  const [startedAt, setStartedAt] = useState(Date.now());
  const [editSet, setEditSet] = useState<{ idx: number; weight: string; reps: string } | null>(
    null,
  );
  const [exIdx, setExIdx] = useState(0);
  // Fila de exercícios (permite pular p/ o fim) + logs POR ID — as séries e
  // cargas ficam presas ao exercício, não à posição, então nada se perde.
  // Também corrige a corrida: antes os logs nasciam dos exercícios padrão,
  // antes dos personalizados carregarem do banco.
  const [order, setOrder] = useState<string[]>([]);
  const [rirInput, setRirInput] = useState("");
  const [logs, setLogs] = useState<Record<string, SessionExercise>>({});
  const [prs, setPrs] = useState<{ exercise: string; type: "weight" | "reps"; value: number }[]>(
    [],
  );

  // true assim que a decisão sobre um rascunho salvo foi aplicada ao estado
  // (retomar, descartar, ou não havia nenhum) — é STATE (não só ref) de
  // propósito: o efeito de reset abaixo precisa rodar DEPOIS que order/logs
  // restaurados já estejam no render; com só uma ref, ele podia rodar no
  // mesmo ciclo com valores antigos e sobrescrever o que acabou de ser retomado.
  const draftDecisionRef = useRef(false); // trava para a decisão rodar 1x só
  const [draftResolved, setDraftResolved] = useState(false);

  // Retoma o treino de onde parou, se houver um rascunho salvo para o MESMO
  // treino (mesmo grupo/dia). Se houver um rascunho de outro treino, pergunta
  // antes de descartar — evita perder progresso não salvo por engano.
  useEffect(() => {
    if (!draftHydrated || draftDecisionRef.current) return;
    draftDecisionRef.current = true;
    if (!draft) {
      setDraftResolved(true);
      return;
    }
    const sameWorkout = draft.type === type && draft.day === (day ?? null);
    if (sameWorkout) {
      setPhase(draft.phase === "done" ? "done" : "workout"); // retomar pula o aquecimento
      setStartedAt(draft.startedAt);
      setOrder(draft.order);
      setLogs(draft.logs);
      setExIdx(draft.exIdx);
      setPrs(draft.prs);
      setExtraIds(draft.extraExerciseIds ?? []);
      setDraftResolved(true);
      toast.info("Treino retomado de onde você parou.");
    } else {
      const startedMin = Math.max(0, Math.round((Date.now() - draft.startedAt) / 60000));
      const draftLabel = GROUP_LABEL_SHORT[draft.type as MuscleGroup] ?? draft.type;
      const wantsResume = confirm(
        `Você tem um treino de ${draftLabel} em andamento (iniciado há ${startedMin} min).\n\n` +
          `Toque OK para continuar ele, ou Cancelar para descartá-lo e iniciar este treino agora.`,
      );
      if (wantsResume) {
        navigate({
          to: "/treino/ativo",
          search: { type: draft.type as MuscleGroup, day: draft.day ?? undefined },
          replace: true,
        });
        // não marca draftResolved — a navegação desmonta este componente
      } else {
        setDraft(null);
        setDraftResolved(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftHydrated]);

  useEffect(() => {
    if (!draftResolved) return; // aguarda a decisão do rascunho primeiro
    const ids = list.map((e) => e.id);
    const anySets = Object.values(logs).some((l) => l.sets.length > 0);
    const sameIds = order.length === ids.length && order.every((id) => ids.includes(id));
    if (!anySets && !sameIds && ids.length) {
      setOrder(ids);
      setLogs(
        Object.fromEntries(
          list.map((e) => [e.id, { exercise_id: e.id, name: e.name, group: e.group, sets: [] }]),
        ),
      );
      setExIdx(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, draftResolved]);

  // Persiste o progresso a cada mudança (depois que já houve alguma atividade
  // real) — assim, sair da tela sem querer não perde o treino em andamento.
  useEffect(() => {
    if (!draftResolved) return;
    const hasProgress = phase !== "warmup" || Object.values(logs).some((l) => l.sets.length > 0);
    if (!hasProgress) return;
    setDraft({
      type,
      day: day ?? null,
      phase,
      startedAt,
      order,
      logs,
      exIdx,
      prs,
      extraExerciseIds: extraIds,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, day, phase, startedAt, order, logs, exIdx, prs, extraIds, draftResolved]);
  const [setInput, setSetInput] = useState({ weight: "", reps: "" });
  // Descanso por timestamp (endsAt): a contagem continua correta mesmo se o
  // navegador acelerar/atrasar o intervalo com a aba em segundo plano.
  const [rest, setRest] = useState<{ endsAt: number; total: number; paused: number | null } | null>(
    null,
  );
  const [restDone, setRestDone] = useState(false);
  const [, setTick] = useState(0); // re-render do contador
  const [restPick, setRestPick] = useState(90);
  const restAlerted = useRef(false);
  // refs com os valores atuais — o callback do setInterval não "congela" o
  // perfil nem o estado do descanso de quando o efeito foi criado.
  const restRef = useRef(rest);
  restRef.current = rest;
  const soundPrefRef = useRef(profile);
  soundPrefRef.current = profile;

  // warmup countdown
  useEffect(() => {
    if (phase !== "warmup") return;
    const id = setInterval(() => setWarmupLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [phase]);

  // contagem do descanso + alerta (som/vibração/título) ao terminar
  useEffect(() => {
    if (!rest || rest.paused != null) return;
    const id = window.setInterval(() => {
      setTick((t) => t + 1);
      if (Date.now() >= rest.endsAt && !restAlerted.current) {
        restAlerted.current = true;
        if (profile.rest_sound_enabled !== false)
          playAlert(profile.rest_sound_type ?? "beep", profile.rest_sound_volume ?? 0.7);
        if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
        toast.success("✅ Descanso concluído — próxima série!");
        const old = document.title;
        document.title = "✅ Descanso concluído!";
        setTimeout(() => (document.title = old), 5000);
        setRest(null);
        setRestDone(true);
      }
    }, 250);
    return () => clearInterval(id);
  }, [rest, profile.rest_sound_enabled, profile.rest_sound_type, profile.rest_sound_volume]);

  const startRest = (sec: number) => {
    restAlerted.current = false;
    setRestDone(false);
    setRest({ endsAt: Date.now() + sec * 1000, total: sec, paused: null });
  };
  const restRemaining = rest
    ? Math.max(0, Math.ceil(((rest.paused ?? rest.endsAt - Date.now()) as number) / 1000))
    : 0;
  const pauseRest = () =>
    setRest((r) => (r && r.paused == null ? { ...r, paused: r.endsAt - Date.now() } : r));
  const resumeRest = () =>
    setRest((r) =>
      r && r.paused != null ? { ...r, endsAt: Date.now() + r.paused, paused: null } : r,
    );
  const restartRest = () => rest && startRest(rest.total);
  const addRest = (sec: number) =>
    setRest((r) =>
      !r
        ? r
        : r.paused != null
          ? { ...r, paused: r.paused + sec * 1000, total: r.total + sec }
          : { ...r, endsAt: r.endsAt + sec * 1000, total: r.total + sec },
    );
  const endRest = () => {
    setRest(null);
    setRestDone(false);
  };

  const byId = useMemo(() => new Map(list.map((e) => [e.id, e])), [list]);
  const current = order.length ? byId.get(order[Math.min(exIdx, order.length - 1)]) : undefined;
  const currentLog = current ? logs[current.id] : undefined;
  const totalSets = list.reduce((a, e) => a + e.sets, 0);
  const doneSets = Object.values(logs).reduce((a, l) => a + l.sets.length, 0);

  // Past PR lookups from previous sessions
  function pastBest(exId: string, exName?: string) {
    let bestW = 0,
      bestR = 0;
    const normName = exName ? normExerciseName(exName) : null;
    for (const s of sessions) {
      const ex = s.exercises.find(
        (x) =>
          x.exercise_id === exId || (normName != null && normExerciseName(x.name) === normName),
      );
      if (!ex) continue;
      for (const st of ex.sets) {
        if (st.weight_kg > bestW) bestW = st.weight_kg;
        if (st.reps > bestR) bestR = st.reps;
      }
    }
    return { bestW, bestR };
  }
  const lastUse = useMemo(() => {
    if (!current) return null;
    const normName = normExerciseName(current.name);
    for (let i = sessions.length - 1; i >= 0; i--) {
      const ex = sessions[i].exercises.find(
        (x) => x.exercise_id === current.id || normExerciseName(x.name) === normName,
      );
      if (ex && ex.sets.length) return ex.sets[ex.sets.length - 1];
    }
    return null;
  }, [sessions, current]);

  // o descanso sugerido cadastrado no exercício vira o tempo padrão
  useEffect(() => {
    if (current?.rest_s) setRestPick(current.rest_s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  // melhor 1RM que já foi feito HOJE neste exercício (para comparar ao vivo)
  const todayBest1rm = useMemo(() => {
    if (!current || !currentLog?.sets.length) return undefined;
    return Math.max(
      ...currentLog.sets.map((st) =>
        oneRepMax(st.weight_kg, st.reps, {
          bodyweight: current.bodyweight,
          bodyweightKg: currentBodyweight,
          exerciseName: current.name,
        }),
      ),
    );
  }, [current, currentLog, currentBodyweight]);

  const comparison = useMemo(
    () => (current ? compareToLast(sessions, current.id, todayBest1rm, current.name) : null),
    [sessions, current, todayBest1rm],
  );
  const stagnation = useMemo(
    () => (current ? detectStagnation(sessions, current.id, 4, current.name) : null),
    [sessions, current],
  );
  const loadTip = useMemo(
    () => (current ? suggestLoad(sessions, current) : null),
    [sessions, current],
  );

  if (list.length === 0) {
    return (
      <div className="p-6">
        <Card>
          Nenhum exercício neste grupo. Adicione exercícios em <strong>/treino</strong>.
        </Card>
      </div>
    );
  }

  // Recalcula TODOS os recordes a partir dos logs atuais — assim, editar uma
  // série recalcula volume e PRs automaticamente (sem duplicatas).
  const recomputePrs = (allLogs: Record<string, SessionExercise>) => {
    const out: { exercise: string; type: "weight" | "reps"; value: number }[] = [];
    for (const log of Object.values(allLogs)) {
      if (!log.sets.length) continue;
      const past = pastBest(log.exercise_id, log.name);
      const bestW = Math.max(...log.sets.map((x) => x.weight_kg));
      const bestR = Math.max(...log.sets.map((x) => x.reps));
      if (bestW > past.bestW && past.bestW > 0)
        out.push({ exercise: log.name, type: "weight", value: bestW });
      if (bestR > past.bestR && past.bestR > 0)
        out.push({ exercise: log.name, type: "reps", value: bestR });
    }
    return out;
  };

  const completeSet = () => {
    if (!current || !currentLog) return;
    const w = parseFloat(setInput.weight.replace(",", ".")) || current.load_kg || 0;
    const r = parseInt(setInput.reps) || 0;
    if (!r) {
      toast.error("Informe as reps");
      return;
    }
    const newSet: WorkoutSet = {
      weight_kg: w,
      reps: r,
      ...(rirInput !== "" ? { rir: Number(rirInput) } : {}),
    };
    setRirInput("");
    const newLogs = {
      ...logs,
      [current.id]: { ...logs[current.id], sets: [...logs[current.id].sets, newSet] },
    };
    setLogs(newLogs);
    const newPrs = recomputePrs(newLogs);
    if (newPrs.length > prs.length) toast.success("🏆 Novo recorde pessoal!");
    setPrs(newPrs);
    setPendingRpe(currentLog.sets.length); // índice da série recém-adicionada
    setSetInput({ weight: String(w), reps: "" });
    unlockAudio();
    startRest(restPick);
  };

  // aplica o RPE escolhido à última série registrada
  const applyRpe = (rpe: number) => {
    if (!current || pendingRpe == null) return;
    setLogs((prev) => ({
      ...prev,
      [current.id]: {
        ...prev[current.id],
        sets: prev[current.id].sets.map((st, i) => (i === pendingRpe ? { ...st, rpe } : st)),
      },
    }));
    setPendingRpe(null);
  };

  // Edição de uma série já concluída (peso/reps) com recálculo automático
  const saveSetEdit = () => {
    if (!editSet || !current || !currentLog) return;
    const w = parseFloat(editSet.weight.replace(",", "."));
    const r = parseInt(editSet.reps);
    if (isNaN(w) || w < 0 || w > 1000) {
      toast.error("Peso inválido");
      return;
    }
    if (!r || r < 1 || r > 200) {
      toast.error("Repetições inválidas");
      return;
    }
    const newLogs = {
      ...logs,
      [current.id]: {
        ...logs[current.id],
        sets: logs[current.id].sets.map((x, i) =>
          i === editSet.idx ? { ...x, weight_kg: w, reps: r } : x,
        ),
      },
    };
    setLogs(newLogs);
    setPrs(recomputePrs(newLogs));
    setEditSet(null);
    toast.success("Série atualizada — volume e recordes recalculados.");
  };

  const prevExercise = () => {
    if (exIdx === 0) return;
    setExIdx((i) => i - 1);
    setSetInput({ weight: "", reps: "" });
    endRest();
    setEditSet(null);
  };

  const nextExercise = () => {
    if (exIdx < order.length - 1) {
      setExIdx((i) => i + 1);
      setSetInput({ weight: "", reps: "" });
      endRest();
      setEditSet(null);
    } else {
      setPhase("done");
    }
  };

  // NOVO: pular exercício (equipamento ocupado) — move para o fim da fila
  // sem perder nenhuma série/carga já registrada.
  const skipExercise = () => {
    if (!current) return;
    if (exIdx >= order.length - 1) {
      toast.info("Este é o último exercício — não há próximo para pular.");
      return;
    }
    const skipped = current.name;
    setOrder((prev) => {
      const next = [...prev];
      const [id] = next.splice(exIdx, 1);
      next.push(id);
      return next;
    });
    setSetInput({ weight: "", reps: "" });
    endRest();
    toast.info(`"${skipped}" foi para o fim da fila — séries registradas mantidas.`);
  };

  // Adiciona um exercício (do banco ou de outro dia da semana) à sessão em
  // andamento, sem alterar o plano do dia — vale só para este treino. Entra
  // na fila logo após o exercício atual.
  const addExtraExercise = (ex: Exercise) => {
    if (list.some((e) => e.id === ex.id)) {
      toast.info("Este exercício já está no treino de hoje.");
      setAddExOpen(false);
      return;
    }
    setExtraIds((prev) => [...prev, ex.id]);
    setLogs((prev) => ({
      ...prev,
      [ex.id]: { exercise_id: ex.id, name: ex.name, group: ex.group, sets: [] },
    }));
    setOrder((prev) => {
      if (prev.includes(ex.id)) return prev;
      const insertAt = Math.min(exIdx + 1, prev.length);
      const next = [...prev];
      next.splice(insertAt, 0, ex.id);
      return next;
    });
    toast.success(`"${ex.name}" adicionado — é o próximo da fila.`);
    setAddExOpen(false);
  };

  const finishWorkout = () => {
    const duration = Math.round((Date.now() - startedAt) / 60000);
    const doneExercises = order
      .map((id) => logs[id])
      .filter((l) => l && l.sets.length > 0)
      .map((l) => {
        const ex = byId.get(l.exercise_id);
        return {
          ...l,
          muscle: ex?.muscle ?? l.muscle,
          ...(ex?.bodyweight ? { bodyweight: true, bodyweight_kg: currentBodyweight } : {}),
        };
      });
    // não grava sessão vazia (nenhuma série registrada) — evita poluir o histórico
    if (doneExercises.length === 0) {
      toast.error("Nenhuma série registrada — o treino não foi salvo.");
      setDraft(null);
      navigate({ to: "/treino" });
      return;
    }
    const session: WorkoutSession = {
      id: `s-${Date.now()}`,
      date: new Date().toISOString(),
      type: type as MuscleGroup,
      duration_min: duration,
      exercises: doneExercises,
      prs,
    };
    setSessions((prev) => [...prev, session]);
    setDraft(null); // treino salvo — não há mais rascunho a retomar
    toast.success("Sessão salva!");
    // verifica conquistas com os dados recém-salvos (pequeno delay p/ persistir)
    setTimeout(async () => {
      const fresh = await checkAchievements();
      for (const a of fresh) toast.success(`${a.icon} Conquista desbloqueada: ${a.name}!`);
    }, 600);
    navigate({ to: "/treino" });
  };

  const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  if (phase === "warmup") {
    return (
      <div className="p-4 md:p-8 max-w-2xl mx-auto">
        <PageHeader
          title="Aquecimento"
          subtitle={`${dayInfo ? `Treino de ${dayInfo.label} · ` : ""}5 minutos de mobilidade leve`}
        />
        <Card className="text-center py-12">
          <Timer className="size-12 mx-auto mb-4 text-primary" />
          <div className="text-6xl font-bold tabular-nums">{fmtTime(warmupLeft)}</div>
          <div className="flex justify-center gap-2 mt-6">
            <Button variant="outline" onClick={() => setPhase("workout")}>
              <SkipForward className="size-4 mr-1" /> Pular
            </Button>
            <Button onClick={() => setPhase("workout")} disabled={warmupLeft > 0}>
              Começar
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (phase === "done") {
    const totalVolume = Object.values(logs).reduce(
      (a, l) => a + l.sets.reduce((b, s) => b + s.weight_kg * s.reps, 0),
      0,
    );
    const duration = Math.round((Date.now() - startedAt) / 60000);
    return (
      <div className="p-4 md:p-8 max-w-2xl mx-auto">
        <PageHeader title="🎉 Treino concluído!" />
        <Card className="mb-4">
          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <div className="text-2xl font-bold">{duration}min</div>
              <div className="text-xs text-muted-foreground">duração</div>
            </div>
            <div>
              <div className="text-2xl font-bold">{Math.round(totalVolume)}kg</div>
              <div className="text-xs text-muted-foreground">volume</div>
            </div>
            <div>
              <div className="text-2xl font-bold">{prs.length}</div>
              <div className="text-xs text-muted-foreground">PRs 🏆</div>
            </div>
          </div>
        </Card>
        {prs.length > 0 && (
          <Card className="mb-4 border-warning/30">
            <div className="font-semibold mb-2">🏆 Novos recordes</div>
            {prs.map((p, i) => (
              <div key={i} className="text-sm">
                {p.exercise} — {p.type === "weight" ? `${p.value}kg` : `${p.value} reps`}
              </div>
            ))}
          </Card>
        )}
        <div className="flex gap-2">
          <Button onClick={() => setConfirmSave(true)} className="flex-1">
            Salvar progresso
          </Button>
          <Button variant="outline" onClick={() => setPhase("workout")}>
            ← Voltar e ajustar
          </Button>
        </div>
        <button
          onClick={() => navigate({ to: "/treino" })}
          className="w-full text-xs text-muted-foreground hover:text-danger underline mt-3"
        >
          Descartar treino sem salvar
        </button>

        {/* segunda confirmação ao salvar */}
        <AlertDialog open={confirmSave} onOpenChange={setConfirmSave}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Salvar este treino?</AlertDialogTitle>
              <AlertDialogDescription>
                {Math.round(totalVolume)} kg de volume em {duration} min
                {prs.length > 0 ? `, com ${prs.length} novo(s) recorde(s) 🏆` : ""}. Os dados serão
                gravados no seu histórico e sincronizados.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Voltar</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  setConfirmSave(false);
                  finishWorkout();
                }}
              >
                Confirmar e salvar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  if (!current || !currentLog) {
    return (
      <div className="p-6">
        <Card>Preparando o treino…</Card>
      </div>
    );
  }

  const setNum = currentLog.sets.length + 1;
  const isLastExercise = exIdx >= order.length - 1;
  const resting = rest != null;
  const restPct = rest ? Math.max(0, Math.min(1, restRemaining / rest.total)) : 0;
  const RING = 2 * Math.PI * 54; // circunferência do anel (r=54)

  return (
    <div className="p-3 pb-6 md:p-8 max-w-md md:max-w-2xl mx-auto">
      {/* ── progresso compacto ── */}
      <div className="mb-3">
        <div className="flex justify-between items-center text-xs text-muted-foreground mb-1">
          <span>
            Exercício{" "}
            <span className="font-semibold text-foreground">
              {exIdx + 1}/{order.length}
            </span>
            {" · "}
            {doneSets}/{totalSets} séries
          </span>
          <button
            onClick={() => setAddExOpen(true)}
            className="flex items-center gap-1 text-primary font-medium shrink-0"
          >
            <Plus className="size-3.5" /> Adicionar
          </button>
        </div>
        <div className="h-1.5 rounded-full bg-muted overflow-hidden">
          <div
            className="h-full bg-primary rounded-full transition-all"
            style={{ width: `${totalSets ? (doneSets / totalSets) * 100 : 0}%` }}
          />
        </div>
      </div>

      {/* ── exercício atual (prioridade 1) ── */}
      <Card className="mb-3 py-3">
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
          {dayInfo ? `Treino de ${dayInfo.label}` : type}
        </div>
        <h2 className="text-xl md:text-2xl font-bold leading-tight mt-0.5">{current.name}</h2>
        <div className="text-xs text-muted-foreground mt-1">
          Meta: {current.sets} × {current.reps}
          {lastUse ? ` · último: ${lastUse.weight_kg}kg × ${lastUse.reps}` : ""}
          {comparison ? ` (há ${comparison.daysAgo}d)` : ""}
        </div>

        {/* Feature 7 — sugestão de carga (dupla progressão) */}
        {loadTip && loadTip.suggestedWeight != null && !currentLog.sets.length && (
          <div className="mt-2 flex items-start gap-2 rounded-lg bg-info/10 border border-info/30 p-2">
            <Lightbulb className="size-4 text-info shrink-0 mt-0.5" />
            <div className="text-xs">
              <span className="font-semibold text-info">Sugestão: {loadTip.suggestedWeight}kg</span>
              <span className="text-muted-foreground"> — {loadTip.reason}</span>
              {loadTip.action === "subir" && (
                <button
                  onClick={() =>
                    setSetInput((p) => ({ ...p, weight: String(loadTip.suggestedWeight) }))
                  }
                  className="ml-1 underline text-info hover:opacity-80"
                >
                  usar
                </button>
              )}
            </div>
          </div>
        )}

        {/* Feature 1 — comparação ao vivo do 1RM vs última sessão */}
        {comparison && todayBest1rm != null && currentLog.sets.length > 0 && (
          <div
            className={`mt-2 flex items-center gap-1.5 rounded-lg p-2 text-xs font-medium ${
              comparison.delta > 0
                ? "bg-success/10 text-success"
                : comparison.delta < 0
                  ? "bg-danger/10 text-danger"
                  : "bg-muted text-muted-foreground"
            }`}
          >
            {comparison.delta > 0 ? (
              <TrendingUp className="size-4" />
            ) : comparison.delta < 0 ? (
              <TrendingDown className="size-4" />
            ) : (
              <Minus className="size-4" />
            )}
            1RM hoje: {todayBest1rm}kg
            {comparison.delta !== 0
              ? ` (${comparison.delta > 0 ? "+" : ""}${comparison.delta}kg vs última: ${comparison.prev1rm}kg)`
              : ` (igual à última: ${comparison.prev1rm}kg)`}
          </div>
        )}

        {/* Feature 4 — alerta de estagnação */}
        {stagnation?.stagnant && (
          <div className="mt-2 flex items-start gap-2 rounded-lg bg-warning/10 border border-warning/30 p-2">
            <AlertTriangle className="size-4 text-warning shrink-0 mt-0.5" />
            <div className="text-xs">
              <span className="font-semibold text-warning">
                Sem recorde há {stagnation.sessionsSincePr} sessões.
              </span>
              <span className="text-muted-foreground">
                {" "}
                Cargas recentes: {stagnation.recentWeights.join(", ")}kg. Considere variar reps, dar
                um deload ou checar recuperação.
              </span>
            </div>
          </div>
        )}
      </Card>

      {/* ── TEMPORIZADOR DE DESCANSO (elemento principal ao descansar) ── */}
      <Card
        className={`mb-3 text-center transition-all duration-300 ${
          resting
            ? "ring-2 ring-primary/70 shadow-lg shadow-primary/10 py-4"
            : restDone
              ? "ring-2 ring-success/70 py-4"
              : "py-2.5"
        }`}
        aria-live="polite"
      >
        {resting ? (
          <>
            <div className="relative mx-auto size-36">
              <svg viewBox="0 0 120 120" className="size-36 -rotate-90">
                <circle
                  cx="60"
                  cy="60"
                  r="54"
                  fill="none"
                  stroke="var(--color-muted)"
                  strokeWidth="7"
                />
                <circle
                  cx="60"
                  cy="60"
                  r="54"
                  fill="none"
                  stroke={restRemaining <= 5 ? "var(--color-success)" : "var(--color-primary)"}
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={RING}
                  strokeDashoffset={RING * (1 - restPct)}
                  className="transition-[stroke-dashoffset] duration-300 ease-linear"
                />
              </svg>
              <div
                className={`absolute inset-0 flex flex-col items-center justify-center ${
                  restRemaining <= 5 ? "animate-pulse" : ""
                }`}
              >
                <span className="text-4xl font-bold tabular-nums">{fmtTime(restRemaining)}</span>
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  {rest.paused != null ? "pausado" : "descanso"}
                </span>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-5 gap-1.5">
              {rest.paused != null ? (
                <Button
                  variant="outline"
                  className="h-11"
                  onClick={resumeRest}
                  aria-label="Continuar descanso"
                >
                  <Play className="size-4" />
                </Button>
              ) : (
                <Button
                  variant="outline"
                  className="h-11"
                  onClick={pauseRest}
                  aria-label="Pausar descanso"
                >
                  <Pause className="size-4" />
                </Button>
              )}
              <Button
                variant="outline"
                className="h-11"
                onClick={restartRest}
                aria-label="Reiniciar descanso"
              >
                <RotateCcw className="size-4" />
              </Button>
              <Button
                variant="outline"
                className="h-11 text-xs font-semibold"
                onClick={() => addRest(15)}
              >
                +15s
              </Button>
              <Button
                variant="outline"
                className="h-11 text-xs font-semibold"
                onClick={() => addRest(30)}
              >
                +30s
              </Button>
              <Button className="h-11 text-xs font-semibold" onClick={endRest}>
                Pular
              </Button>
            </div>

            {/* Feature 3 — RPE da série recém-concluída (opcional) */}
            {pendingRpe != null && (
              <div className="mt-3 pt-3 border-t border-border">
                <div className="text-[11px] text-muted-foreground mb-1.5">
                  Como foi o esforço dessa série?{" "}
                  <span className="opacity-70">(RPE, opcional)</span>
                </div>
                <div className="grid grid-cols-10 gap-1">
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      onClick={() => applyRpe(n)}
                      className={`h-8 rounded text-xs font-bold transition ${
                        n <= 5
                          ? "bg-success/15 text-success hover:bg-success/30"
                          : n <= 8
                            ? "bg-warning/15 text-warning hover:bg-warning/30"
                            : "bg-danger/15 text-danger hover:bg-danger/30"
                      }`}
                      title={
                        n <= 5
                          ? "tranquilo"
                          : n <= 8
                            ? "desafiador"
                            : n === 10
                              ? "falha total"
                              : "muito difícil"
                      }
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <div className="flex justify-between text-[9px] text-muted-foreground mt-1 px-0.5">
                  <span>fácil</span>
                  <span>quase falha</span>
                </div>
              </div>
            )}
          </>
        ) : restDone ? (
          <div className="flex flex-col items-center gap-2">
            <BellRing className="size-8 text-success animate-bounce" />
            <div className="font-semibold text-success">Descanso concluído!</div>
            <div className="text-xs text-muted-foreground">Pode iniciar a série {setNum}.</div>
            <Button size="sm" variant="outline" className="h-9" onClick={() => setRestDone(false)}>
              Ok, bora 💪
            </Button>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground flex-wrap">
            <span>Descanso automático:</span>
            {[60, 90, 120, 180].map((sec) => (
              <button
                key={sec}
                onClick={() => setRestPick(sec)}
                className={`px-2.5 py-1 rounded-full border text-xs font-semibold transition ${
                  restPick === sec
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border text-muted-foreground"
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>
        )}
      </Card>

      {/* ── série atual + registro ── */}
      <Card className="mb-3">
        <div className="flex items-baseline justify-between mb-2">
          <div className="font-semibold">
            Série {Math.min(setNum, current.sets)}
            {setNum > current.sets ? "+" : ""} de {current.sets}
          </div>
          <span className="text-xs text-muted-foreground">{currentLog.sets.length} concluídas</span>
        </div>

        <div className="grid grid-cols-2 gap-2 mb-3">
          <div>
            <label className="text-[11px] text-muted-foreground block mb-1">Peso (kg)</label>
            <Input
              type="text"
              step="0.5"
              inputMode="decimal"
              className="h-12 text-lg text-center font-semibold"
              placeholder={current.load_kg ? String(current.load_kg) : "0"}
              value={setInput.weight}
              onChange={(e) =>
                setSetInput({ ...setInput, weight: e.target.value.replace(",", ".") })
              }
              aria-label="Peso em kg"
            />
          </div>
          <div>
            <label className="text-[11px] text-muted-foreground block mb-1">Repetições</label>
            <Input
              type="number"
              inputMode="numeric"
              className="h-12 text-lg text-center font-semibold"
              placeholder={current.reps}
              value={setInput.reps}
              onChange={(e) => setSetInput({ ...setInput, reps: e.target.value })}
              aria-label="Repetições"
            />
          </div>
        </div>

        <label className="block text-sm mb-3">
          Repetições em reserva (RIR, opcional)
          <Input
            type="number"
            min="0"
            max="10"
            value={rirInput}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "" || (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 10))
                setRirInput(v);
            }}
          />
        </label>
        {/* séries concluídas como chips compactos (toque para editar) */}
        {currentLog.sets.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {currentLog.sets.map((st, i) => (
              <button
                key={i}
                onClick={() =>
                  setEditSet({ idx: i, weight: String(st.weight_kg), reps: String(st.reps) })
                }
                className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs tabular-nums transition ${
                  editSet?.idx === i
                    ? "border-primary bg-primary/15"
                    : "border-success/40 bg-success/10 text-foreground"
                }`}
                aria-label={`Editar série ${i + 1}: ${st.weight_kg}kg × ${st.reps}`}
              >
                <Check className="size-3 text-success" />
                {st.weight_kg}kg×{st.reps}
                <Pencil className="size-2.5 text-muted-foreground" />
              </button>
            ))}
          </div>
        )}

        {/* editor inline da série selecionada */}
        {editSet && (
          <div className="mt-2 flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 p-2">
            <span className="text-xs shrink-0">Série {editSet.idx + 1}:</span>
            <Input
              type="number"
              step="0.5"
              inputMode="decimal"
              className="h-9 w-20 text-center"
              value={editSet.weight}
              onChange={(e) => setEditSet({ ...editSet, weight: e.target.value })}
              aria-label="Peso (kg)"
              autoFocus
            />
            <span className="text-xs text-muted-foreground">kg ×</span>
            <Input
              type="number"
              inputMode="numeric"
              className="h-9 w-16 text-center"
              value={editSet.reps}
              onChange={(e) => setEditSet({ ...editSet, reps: e.target.value })}
              aria-label="Repetições"
            />
            <Button size="sm" className="h-9" onClick={saveSetEdit}>
              OK
            </Button>
            <Button size="sm" variant="ghost" className="h-9" onClick={() => setEditSet(null)}>
              ✕
            </Button>
          </div>
        )}
      </Card>

      {/* ── ações principais (grandes, para uma mão) ── */}
      <Button onClick={completeSet} className="w-full h-14 text-lg font-bold mb-2">
        ✅ Concluir série {Math.min(setNum, current.sets)}
      </Button>

      <div className="grid grid-cols-3 gap-2 mb-2">
        <Button
          onClick={prevExercise}
          variant="outline"
          className="h-12"
          disabled={exIdx === 0}
          aria-label="Exercício anterior"
        >
          <ChevronLeft className="size-4" /> Anterior
        </Button>
        <Button
          onClick={skipExercise}
          variant="outline"
          className="h-12"
          disabled={isLastExercise}
          aria-label="Pular exercício"
        >
          <SkipForward className="size-4" /> Pular
        </Button>
        <Button
          onClick={nextExercise}
          variant={isLastExercise ? "outline" : "default"}
          className="h-12"
          aria-label={isLastExercise ? "Revisar treino antes de finalizar" : "Próximo exercício"}
          title={
            isLastExercise
              ? "Abre a tela de resumo do treino para você conferir tudo antes de salvar"
              : "Avança para o próximo exercício"
          }
        >
          {isLastExercise ? "Revisar ✓" : "Próximo →"}
        </Button>
      </div>

      <Button
        onClick={() => setConfirmFinish(true)}
        variant={isLastExercise ? "default" : "outline"}
        className={`w-full h-12 font-semibold ${isLastExercise ? "" : "text-muted-foreground"}`}
      >
        🏁 Finalizar treino
      </Button>
      {isLastExercise && (
        <p className="text-[11px] text-muted-foreground text-center mt-2">
          <strong>Revisar ✓</strong> abre o resumo do treino (volume, recordes e duração) para você
          conferir antes de salvar.
        </p>
      )}

      {/* confirmação ao finalizar (evita toque acidental) */}
      <AlertDialog open={confirmFinish} onOpenChange={setConfirmFinish}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Finalizar o treino?</AlertDialogTitle>
            <AlertDialogDescription>
              Você concluiu {doneSets} de {totalSets} séries
              {doneSets < totalSets ? " — ainda há séries pendentes." : "."} Ao finalizar, você vai
              para a tela de revisão, onde poderá conferir tudo antes de salvar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar treinando</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmFinish(false);
                setPhase("done");
              }}
            >
              Finalizar e revisar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Adicionar exercício avulso à sessão em andamento */}
      <Dialog open={addExOpen} onOpenChange={setAddExOpen}>
        <DialogContent className="max-w-sm max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Adicionar exercício</DialogTitle>
          </DialogHeader>
          <div className="text-xs text-muted-foreground mb-1">
            Entra na fila logo após o exercício atual — só vale para o treino de hoje.
          </div>
          <Input
            placeholder="Buscar exercício..."
            value={addExQuery}
            onChange={(e) => setAddExQuery(e.target.value)}
            className="mb-2"
          />
          <div className="space-y-3">
            {weekOptions.filter(addExFilter).length > 0 && (
              <div>
                <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">
                  Da sua semana ({GROUP_LABEL_SHORT[type as MuscleGroup]})
                </div>
                <div className="space-y-1">
                  {weekOptions.filter(addExFilter).map((e) => (
                    <button
                      key={e.id}
                      onClick={() => addExtraExercise(e)}
                      className="w-full text-left rounded-lg border border-border hover:border-primary hover:bg-accent px-3 py-2 text-sm"
                    >
                      {e.name}
                      <span className="text-xs text-muted-foreground ml-1">
                        · {e.sets}×{e.reps}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {bankOptions.filter(addExFilter).length > 0 && (
              <div>
                <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-1.5">
                  Banco de exercícios
                </div>
                <div className="space-y-1">
                  {bankOptions.filter(addExFilter).map((e) => (
                    <button
                      key={e.id}
                      onClick={() => addExtraExercise(e)}
                      className="w-full text-left rounded-lg border border-border hover:border-primary hover:bg-accent px-3 py-2 text-sm"
                    >
                      {e.name}
                      <span className="text-xs text-muted-foreground ml-1">
                        · {GROUP_LABEL_SHORT[e.group]}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {weekOptions.filter(addExFilter).length === 0 &&
              bankOptions.filter(addExFilter).length === 0 && (
                <div className="text-sm text-muted-foreground text-center py-4">
                  Nenhum exercício encontrado.
                </div>
              )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
