import { useEffect, useState } from "react";
import { Card } from "./Shell";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { getSupabase, cloudUser } from "@/lib/hlt/supabase";
import {
  bindCloudAccount,
  conflicts,
  resolveConflict,
  onSyncState,
  type Conflict,
} from "@/lib/hlt/sync";
import { downloadRecoverySnapshot } from "@/lib/hlt/storage";
import { toast } from "sonner";
export function CloudAccount() {
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [account, setAccount] = useState<string | null>(null),
    [pending, setPending] = useState<Conflict[]>([]),
    [busy, setBusy] = useState(false);
  const refresh = () => {
    void cloudUser().then((u) => setAccount(u?.email ?? null));
    void conflicts().then(setPending);
  };
  useEffect(() => {
    refresh();
    const sub = getSupabase()?.auth.onAuthStateChange(() => setTimeout(refresh, 0));
    const off = onSyncState(refresh);
    return () => {
      sub?.data.subscription.unsubscribe();
      off();
    };
  }, []);
  async function action(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível concluir.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="mb-4 space-y-3">
      <h2 className="font-semibold">Conta e proteção dos dados</h2>
      <p className="text-sm text-muted-foreground">
        Seus dados locais continuam neste navegador. Para sincronizar, entre na mesma conta em cada
        aparelho. A sincronização antiga sem login foi desativada.
      </p>
      {account ? (
        <>
          <p className="text-sm">Conectado: {account}</p>
          <Button disabled={busy} onClick={() => action(bindCloudAccount)}>
            Vincular dados locais e sincronizar
          </Button>
          <Button
            className="ml-2"
            variant="outline"
            disabled={busy}
            onClick={() =>
              action(async () => {
                const r = await getSupabase()!.auth.signOut();
                if (r.error) throw r.error;
              })
            }
          >
            Sair
          </Button>
        </>
      ) : (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void action(async () => {
              const sb = getSupabase();
              if (!sb) throw new Error("Nuvem indisponível.");
              const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
              if (error) throw error;
              setPassword("");
            });
          }}
        >
          <label className="flex-1 text-sm">
            E-mail
            <Input
              name="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="flex-1 text-sm">
            Senha
            <Input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <Button className="self-end" type="submit" disabled={busy}>
            Entrar
          </Button>
        </form>
      )}
      <Button
        variant="outline"
        disabled={busy}
        onClick={() =>
          action(async () => {
            const json = await downloadRecoverySnapshot();
            const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
            const a = document.createElement("a");
            a.href = url;
            a.download = "garou-recuperacao.json";
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          })
        }
      >
        Baixar última cópia de recuperação
      </Button>
      {pending.map((c) => (
        <details key={c.key} className="border rounded-lg p-3">
          <summary>Revisar conflito: {c.key}</summary>
          <div className="grid sm:grid-cols-2 gap-3 my-3">
            <div>
              <h3>Local</h3>
              <pre className="text-xs overflow-auto max-h-56">
                {JSON.stringify(c.local, null, 2)}
              </pre>
            </div>
            <div>
              <h3>Nuvem</h3>
              <pre className="text-xs overflow-auto max-h-56">
                {JSON.stringify(c.remote, null, 2)}
              </pre>
            </div>
          </div>
          <p className="text-sm mb-2">Uma cópia local é preservada antes de aplicar sua escolha.</p>
          <Button disabled={busy} onClick={() => action(() => resolveConflict(c.key, "local"))}>
            Manter local
          </Button>
          <Button
            className="ml-2"
            disabled={busy}
            variant="outline"
            onClick={() => action(() => resolveConflict(c.key, "remote"))}
          >
            Usar nuvem
          </Button>
        </details>
      ))}
    </Card>
  );
}
