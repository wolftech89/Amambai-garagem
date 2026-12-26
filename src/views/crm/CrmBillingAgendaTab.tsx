import React, { useMemo, useRef, useState } from 'react';
import { BookOpen, Calendar, Copy, QrCode, Trash2, Upload } from 'lucide-react';
import type { CrmSnapshot } from '../../types/crm';
import { formatCurrency, formatDateBR, formatDateTimeBR } from '../../utils/format';

interface CrmBillingAgendaTabProps {
  data: CrmSnapshot;
  isAdmin: boolean;
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  onRefresh: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error') => void;
}

export const CrmBillingAgendaTab: React.FC<CrmBillingAgendaTabProps> = ({
  data,
  isAdmin,
  apiFetch,
  onRefresh,
  notify,
}) => {
  const [busy, setBusy] = useState(false);
  const [chContato, setChContato] = useState(data.contacts[0]?.id || '');
  const [chDesc, setChDesc] = useState('');
  const [chValor, setChValor] = useState('');
  const [chVenc, setChVenc] = useState(
    new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const receiptInputRef = useRef<HTMLInputElement | null>(null);
  const [receiptChargeId, setReceiptChargeId] = useState<string>('');

  const [apContato, setApContato] = useState(data.contacts[0]?.id || '');
  const [apTitulo, setApTitulo] = useState('');
  const [apData, setApData] = useState(
    new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 16)
  );

  const [kbCat, setKbCat] = useState('Atendimento');
  const [kbPerg, setKbPerg] = useState('');
  const [kbResp, setKbResp] = useState('');

  const contactMap = useMemo(
    () => new Map(data.contacts.map((c) => [c.id, c])),
    [data.contacts]
  );

  const handleCreateCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch<{ mode: string }>('/api/crm/charges', {
        method: 'POST',
        body: JSON.stringify({
          contatoId: chContato,
          descricao: chDesc.trim(),
          valor: Number(chValor),
          vencimento: chVenc,
        }),
      });
      setChDesc('');
      setChValor('');
      await onRefresh();
      notify(
        res.mode === 'asaas_live'
          ? 'Cobrança Pix criada no Asaas!'
          : 'Cobrança salva localmente (defina ASAAS_API_KEY no servidor para emitir Pix real).'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao criar cobrança.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleChargeStatus = async (id: string, status: 'pago' | 'vencido' | 'cancelado') => {
    try {
      await apiFetch(`/api/crm/charges/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await onRefresh();
      notify(`Cobrança atualizada para ${status}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao atualizar cobrança.', 'error');
    }
  };

  const handleReceiptFile = async (file: File) => {
    if (!receiptChargeId) return;
    if (file.size > 2 * 1024 * 1024) {
      notify('Comprovante acima de 2 MB.', 'error');
      return;
    }
    setBusy(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
        reader.onerror = () => reject(new Error('Falha ao ler comprovante.'));
        reader.readAsDataURL(file);
      });
      await apiFetch('/api/crm/media/analyze', {
        method: 'POST',
        body: JSON.stringify({
          mimeType: file.type || 'image/jpeg',
          base64Data,
          contexto: 'comprovante_pix',
          chargeId: receiptChargeId,
        }),
      });
      await onRefresh();
      notify('Comprovante lido pelo Gemini e anexado à cobrança.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao ler comprovante.', 'error');
    } finally {
      setBusy(false);
      setReceiptChargeId('');
      if (receiptInputRef.current) receiptInputRef.current.value = '';
    }
  };

  const handleCreateAppt = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/crm/appointments', {
        method: 'POST',
        body: JSON.stringify({
          contatoId: apContato,
          titulo: apTitulo.trim(),
          dataHora: new Date(apData).toISOString(),
          duracaoMin: 30,
        }),
      });
      setApTitulo('');
      await onRefresh();
      notify('Agendamento registrado.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao agendar.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateKb = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/crm/knowledge', {
        method: 'POST',
        body: JSON.stringify({
          categoria: kbCat.trim(),
          pergunta: kbPerg.trim(),
          respostaAprovada: kbResp.trim(),
        }),
      });
      setKbPerg('');
      setKbResp('');
      await onRefresh();
      notify('FAQ aprovada adicionada à Base de Conhecimento.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao salvar FAQ.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteKb = async (id: string) => {
    try {
      await apiFetch(`/api/crm/knowledge/${id}`, { method: 'DELETE' });
      await onRefresh();
      notify('FAQ removida.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao remover FAQ.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <input
        ref={receiptInputRef}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleReceiptFile(f);
        }}
      />

      {/* Cobranças Pix Asaas */}
      <section className="hud-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-cyan-300" />
            <div>
              <h3 className="text-base font-semibold text-white">Cobranças Pix (Asaas)</h3>
              <p className="text-xs text-slate-400">
                Status:{' '}
                <strong className={data.integrations.asaasConfigured ? 'text-emerald-400' : 'text-amber-400'}>
                  {data.integrations.asaasConfigured
                    ? 'Asaas conectado (emissão Pix real)'
                    : 'Modo registro local (aguardando ASAAS_API_KEY no servidor)'}
                </strong>
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={(e) => void handleCreateCharge(e)} className="grid grid-cols-1 md:grid-cols-5 gap-2">
          <select
            required
            value={chContato}
            onChange={(e) => setChContato(e.target.value)}
            className="px-3 py-2 rounded-lg border border-cyan-500/25 text-xs"
          >
            <option value="">Contato...</option>
            {data.contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
          <input
            required
            value={chDesc}
            onChange={(e) => setChDesc(e.target.value)}
            placeholder="Descrição"
            className="px-3 py-2 rounded-lg border border-cyan-500/25 text-xs md:col-span-2"
          />
          <input
            required
            type="number"
            step="0.01"
            min="0.01"
            value={chValor}
            onChange={(e) => setChValor(e.target.value)}
            placeholder="Valor (R$)"
            className="px-3 py-2 rounded-lg border border-cyan-500/25 text-xs font-mono"
          />
          <div className="flex gap-2">
            <input
              required
              type="date"
              value={chVenc}
              onChange={(e) => setChVenc(e.target.value)}
              className="flex-1 min-w-0 px-2 py-2 rounded-lg border border-cyan-500/25 text-xs"
            />
            <button
              type="submit"
              disabled={busy || data.contacts.length === 0}
              className="px-3 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-xs font-medium hover:bg-cyan-400 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              Gerar
            </button>
          </div>
        </form>

        <div className="divide-y divide-slate-800/80">
          {data.charges.length === 0 ? (
            <p className="py-5 text-center text-xs text-slate-400">Nenhuma cobrança registrada.</p>
          ) : (
            data.charges.map((ch) => (
              <div key={ch.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-100">
                    {ch.descricao}{' '}
                    <span className="font-mono text-xs text-slate-400">
                      · {contactMap.get(ch.contatoId)?.nome || 'Contato'}
                    </span>
                  </p>
                  <p className="text-xs font-mono tabular-nums text-slate-400">
                    {formatCurrency(ch.valor)} · venc. {formatDateBR(ch.vencimento)} ·{' '}
                    <span
                      className={
                        ch.status === 'pago'
                          ? 'text-emerald-400 font-semibold'
                          : ch.status === 'vencido'
                            ? 'text-rose-400 font-semibold'
                            : 'text-amber-400'
                      }
                    >
                      {ch.status}
                    </span>
                  </p>
                  {ch.comprovanteAnalise && (
                    <p className="text-[11px] text-emerald-400 mt-0.5">
                      Comprovante lido: {String(ch.comprovanteAnalise.resumo || 'Anexado')}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5 shrink-0">
                  {ch.pixCopiaCola && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(ch.pixCopiaCola || '');
                        notify('Código Pix copiado.');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-cyan-500/20 text-xs text-slate-300 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      Pix
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setReceiptChargeId(ch.id);
                      receiptInputRef.current?.click();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-cyan-500/20 text-xs text-slate-300 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    Ler comprovante
                  </button>
                  {ch.status !== 'pago' && (
                    <button
                      type="button"
                      onClick={() => void handleChargeStatus(ch.id, 'pago')}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-semibold border border-emerald-400/70 text-xs cursor-pointer"
                    >
                      Marcar pago
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Agendamentos */}
        <section className="hud-panel p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-cyan-300" />
            <h3 className="text-base font-semibold text-white">Agendamentos</h3>
          </div>
          <form onSubmit={(e) => void handleCreateAppt(e)} className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <select
                required
                value={apContato}
                onChange={(e) => setApContato(e.target.value)}
                className="px-3 py-2 rounded-lg border border-cyan-500/25 text-xs"
              >
                <option value="">Contato...</option>
                {data.contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
              <input
                required
                type="datetime-local"
                value={apData}
                onChange={(e) => setApData(e.target.value)}
                className="px-3 py-2 rounded-lg border border-cyan-500/25 text-xs"
              />
            </div>
            <div className="flex gap-2">
              <input
                required
                value={apTitulo}
                onChange={(e) => setApTitulo(e.target.value)}
                placeholder="Assunto do agendamento"
                className="flex-1 px-3 py-2 rounded-lg border border-cyan-500/25 text-xs"
              />
              <button
                type="submit"
                disabled={busy || data.contacts.length === 0}
                className="px-3 py-2 rounded-lg bg-cyan-500/15 text-cyan-200 border border-cyan-400/45 text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                Agendar
              </button>
            </div>
          </form>
          <div className="divide-y divide-slate-800/80">
            {data.appointments.length === 0 ? (
              <p className="py-5 text-center text-xs text-slate-400">Nenhum agendamento.</p>
            ) : (
              data.appointments.map((ap) => (
                <div key={ap.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-medium text-slate-100">{ap.titulo}</p>
                    <p className="text-slate-400 font-mono">
                      {contactMap.get(ap.contatoId)?.nome || 'Contato'} · {formatDateTimeBR(ap.dataHora)}
                    </p>
                  </div>
                  <span className="text-slate-400">{ap.status}</span>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Base de conhecimento aprovada */}
        <section className="hud-panel p-5 space-y-4">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-cyan-300" />
            <h3 className="text-base font-semibold text-white">
              Base de conhecimento aprovada ({data.knowledgeBase.length})
            </h3>
          </div>
          <form onSubmit={(e) => void handleCreateKb(e)} className="space-y-2">
            <div className="grid grid-cols-3 gap-2">
              <input
                required
                value={kbCat}
                onChange={(e) => setKbCat(e.target.value)}
                placeholder="Categoria"
                className="px-3 py-2 rounded-lg border border-cyan-500/25 text-xs"
              />
              <input
                required
                value={kbPerg}
                onChange={(e) => setKbPerg(e.target.value)}
                placeholder="Pergunta frequente"
                className="col-span-2 px-3 py-2 rounded-lg border border-cyan-500/25 text-xs"
              />
            </div>
            <div className="flex gap-2">
              <input
                required
                value={kbResp}
                onChange={(e) => setKbResp(e.target.value)}
                placeholder="Resposta oficial que os agentes podem afirmar"
                className="flex-1 px-3 py-2 rounded-lg border border-cyan-500/25 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="px-3 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-xs font-medium cursor-pointer"
              >
                Aprovar
              </button>
            </div>
          </form>
          <div className="divide-y divide-slate-800/80 max-h-[260px] overflow-y-auto">
            {data.knowledgeBase.length === 0 ? (
              <p className="py-5 text-center text-xs text-slate-400">
                Cadastre respostas oficiais para impedir que os agentes inventem prazos ou preços.
              </p>
            ) : (
              data.knowledgeBase.map((item) => (
                <div key={item.id} className="py-2.5 flex items-start justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-100">
                      [{item.categoria}] {item.pergunta}
                    </p>
                    <p className="text-slate-400 mt-0.5">{item.respostaAprovada}</p>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteKb(item.id)}
                      className="p-1 text-slate-400 hover:text-rose-300 cursor-pointer shrink-0"
                      title="Remover"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
