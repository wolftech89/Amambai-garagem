import React, { useMemo, useState } from 'react';
import { Route, Pencil, Trash2, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import type { BusLine } from '../types';
import { formatKm } from '../utils/format';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

interface LineForm {
  codigo: string;
  nome: string;
  origem: string;
  destino: string;
  distanciaKm: string;
  horarios: string;
  ativa: boolean;
  observacoes: string;
}

const emptyForm = (): LineForm => ({
  codigo: '',
  nome: '',
  origem: '',
  destino: '',
  distanciaKm: '',
  horarios: '',
  ativa: true,
  observacoes: '',
});

export const LinesView: React.FC<{ openCreateSignal: number }> = ({ openCreateSignal }) => {
  const { role } = useAuth();
  const { lines, buses, saveLine, deleteLine, allocateBusToLine } = useData();
  const { showToast } = useToast();
  const canEdit = role === 'admin_ti' || role === 'gestor_frota';
  const canDelete = role === 'admin_ti';

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<LineForm>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  React.useEffect(() => {
    if (openCreateSignal > 0 && canEdit) {
      setEditingId(null);
      setForm(emptyForm());
      setFormOpen(true);
    }
  }, [openCreateSignal, canEdit]);

  const busesByLine = useMemo(() => {
    const map = new Map<string, typeof buses>();
    for (const bus of buses) {
      if (!bus.linhaId) continue;
      const arr = map.get(bus.linhaId) || [];
      arr.push(bus);
      map.set(bus.linhaId, arr);
    }
    return map;
  }, [buses]);

  const openEdit = (line: BusLine) => {
    setEditingId(line.id);
    setForm({
      codigo: line.codigo,
      nome: line.nome,
      origem: line.origem,
      destino: line.destino,
      distanciaKm: String(line.distanciaKm),
      horarios: line.horarios || '',
      ativa: line.ativa,
      observacoes: line.observacoes || '',
    });
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const dist = Number(form.distanciaKm || 0);
    if (!Number.isFinite(dist) || dist < 0) {
      showToast('Informe uma distância em KM válida.', 'error');
      return;
    }
    setSaving(true);
    try {
      await saveLine(
        {
          codigo: form.codigo.trim(),
          nome: form.nome.trim(),
          origem: form.origem.trim(),
          destino: form.destino.trim(),
          distanciaKm: dist,
          ativa: form.ativa,
          ...(form.horarios.trim() ? { horarios: form.horarios.trim() } : {}),
          ...(form.observacoes.trim() ? { observacoes: form.observacoes.trim() } : {}),
        },
        editingId || undefined
      );
      setFormOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar linha.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAllocate = async (busId: string, linhaId: string) => {
    if (!busId) return;
    try {
      await allocateBusToLine(busId, linhaId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao alocar ônibus.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {lines.length === 0 ? (
        <div className="hud-panel p-8 text-center">
          <Route className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-100">Nenhuma linha cadastrada</p>
          <p className="mt-1 text-xs text-slate-400">
            Cadastre as rotas intermunicipais, urbanas ou de fretamento e aloque os ônibus de cada linha.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {lines.map((line) => {
            const allocated = busesByLine.get(line.id) || [];
            const availableBuses = buses.filter((b) => b.linhaId !== line.id);
            return (
              <div key={line.id} className="hud-panel p-5 flex flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-400 font-mono">
                      <span>{line.codigo}</span>
                      <span aria-hidden="true">·</span>
                      <span className={line.ativa ? 'text-emerald-400 font-medium' : 'text-slate-400'}>
                        {line.ativa ? 'Ativa' : 'Inativa'}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-white mt-1 truncate">{line.nome}</h3>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-400 flex-wrap">
                      <span>{line.origem}</span>
                      <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                      <span>{line.destino}</span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono tabular-nums">{formatKm(line.distanciaKm)}</span>
                    </div>
                    {line.horarios && (
                      <p className="mt-1.5 text-xs text-slate-400">Horários: {line.horarios}</p>
                    )}
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(line)}
                        className="p-2 rounded-lg text-slate-400 hover:text-cyan-200 hover:bg-cyan-500/15 cursor-pointer"
                        aria-label={`Editar linha ${line.codigo}`}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      {canDelete &&
                        (confirmDeleteId === line.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void deleteLine(line.id).then(() => setConfirmDeleteId(null))}
                              className="px-2 py-1 rounded bg-rose-500 text-white text-[11px] font-semibold hover:bg-rose-400 cursor-pointer"
                            >
                              Excluir
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded border border-slate-700 text-[11px] text-slate-300 cursor-pointer"
                            >
                              Não
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(line.id)}
                            className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                            aria-label={`Excluir linha ${line.codigo}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ))}
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-4 border-t border-slate-800/80 flex-1 space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Ônibus alocados ({allocated.length})</span>
                  </div>
                  {allocated.length === 0 ? (
                    <p className="text-xs text-slate-400">Nenhum ônibus alocado nesta linha.</p>
                  ) : (
                    <div className="divide-y divide-slate-800/80">
                      {allocated.map((bus) => (
                        <div key={bus.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="font-mono text-slate-100">
                            <span className="font-semibold">{bus.prefixo}</span>
                            <span className="text-slate-400 mx-1.5">·</span>
                            <span className="text-slate-400">{bus.placa}</span>
                          </div>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => void handleAllocate(bus.id, '')}
                              className="text-slate-400 hover:text-rose-300 font-medium cursor-pointer"
                            >
                              Desalocar
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {canEdit && availableBuses.length > 0 && (
                    <div className="pt-2">
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          void handleAllocate(e.target.value, line.id);
                          e.target.value = '';
                        }}
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs text-slate-300 focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
                        aria-label={`Alocar ônibus à linha ${line.nome}`}
                      >
                        <option value="">+ Alocar ônibus nesta linha...</option>
                        {availableBuses.map((bus) => (
                          <option key={bus.id} value={bus.id}>
                            {bus.prefixo} · {bus.placa} ({bus.modelo})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Editar linha' : 'Cadastrar linha'}
        footer={
          <>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-sm font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="line-form"
              disabled={saving}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm font-medium hover:bg-cyan-400 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Salvando...' : editingId ? 'Salvar alterações' : 'Cadastrar'}
            </button>
          </>
        }
      >
        <form id="line-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Código *</label>
            <input
              required
              value={form.codigo}
              onChange={(e) => setForm({ ...form, codigo: e.target.value })}
              placeholder="Ex: L-01"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Distância (km) *</label>
            <input
              type="number"
              required
              min={0}
              step="0.1"
              value={form.distanciaKm}
              onChange={(e) => setForm({ ...form, distanciaKm: e.target.value })}
              placeholder="Ex: 145"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Nome da linha *</label>
            <input
              required
              value={form.nome}
              onChange={(e) => setForm({ ...form, nome: e.target.value })}
              placeholder="Ex: Amambai — Campo Grande"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Origem *</label>
            <input
              required
              value={form.origem}
              onChange={(e) => setForm({ ...form, origem: e.target.value })}
              placeholder="Amambai"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Destino *</label>
            <input
              required
              value={form.destino}
              onChange={(e) => setForm({ ...form, destino: e.target.value })}
              placeholder="Campo Grande"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-300 mb-1">Horários de saída</label>
            <input
              value={form.horarios}
              onChange={(e) => setForm({ ...form, horarios: e.target.value })}
              placeholder="Ex: 06:00 · 12:30 · 18:00"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-cyan-500/25 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-400/25 focus:border-cyan-400"
            />
          </div>
          <div className="sm:col-span-2 flex items-center gap-2">
            <input
              id="line-active"
              type="checkbox"
              checked={form.ativa}
              onChange={(e) => setForm({ ...form, ativa: e.target.checked })}
              className="w-4 h-4 accent-cyan-400"
            />
            <label htmlFor="line-active" className="text-sm text-slate-300">
              Linha ativa para operação
            </label>
          </div>
        </form>
      </Modal>
    </div>
  );
};
