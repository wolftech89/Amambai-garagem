import React, { useMemo, useState } from 'react';
import { Fuel, Gauge, Download } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import {
  exportToCsv,
  formatCurrency,
  formatDateBR,
  formatKm,
  formatNumber,
  todayISO,
} from '../utils/format';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

export const FuelMileageView: React.FC<{ openCreateSignal: number }> = ({ openCreateSignal }) => {
  const { role } = useAuth();
  const { buses, lines, fuelLogs, mileageLogs, addFuelLog, addMileageLog } = useData();
  const { showToast } = useToast();
  const canCreate = role === 'admin_ti' || role === 'gestor_frota' || role === 'mecanico';

  const [tab, setTab] = useState<'fuel' | 'mileage'>('fuel');
  const [busFilter, setBusFilter] = useState('');
  const [fuelModalOpen, setFuelModalOpen] = useState(false);
  const [kmModalOpen, setKmModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [fuelForm, setFuelForm] = useState({
    busId: '',
    data: todayISO(),
    kmAtual: '',
    litros: '',
    valorTotal: '',
    tanqueCheio: true,
    posto: '',
    motorista: '',
    observacoes: '',
  });

  const [kmForm, setKmForm] = useState({
    busId: '',
    data: todayISO(),
    kmAtual: '',
    linhaId: '',
    motorista: '',
    observacoes: '',
  });

  React.useEffect(() => {
    if (openCreateSignal > 0 && canCreate) {
      if (tab === 'fuel') {
        setFuelForm((prev) => ({
          ...prev,
          busId: prev.busId || buses[0]?.id || '',
          data: todayISO(),
          kmAtual: '',
          litros: '',
          valorTotal: '',
        }));
        setFuelModalOpen(true);
      } else {
        setKmForm((prev) => ({
          ...prev,
          busId: prev.busId || buses[0]?.id || '',
          data: todayISO(),
          kmAtual: '',
        }));
        setKmModalOpen(true);
      }
    }
  }, [openCreateSignal, canCreate, tab, buses]);

  const selectedFuelBus = buses.find((b) => b.id === fuelForm.busId);
  const selectedKmBus = buses.find((b) => b.id === kmForm.busId);

  const filteredFuel = useMemo(
    () => fuelLogs.filter((f) => (!busFilter ? true : f.busId === busFilter)),
    [fuelLogs, busFilter]
  );

  const filteredKm = useMemo(
    () => mileageLogs.filter((m) => (!busFilter ? true : m.busId === busFilter)),
    [mileageLogs, busFilter]
  );

  const totalLitros = filteredFuel.reduce((a, f) => a + f.litros, 0);
  const totalValorFuel = filteredFuel.reduce((a, f) => a + f.valorTotal, 0);

  const handleFuelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const kmAtual = Number(fuelForm.kmAtual);
    const litros = Number(fuelForm.litros);
    const valorTotal = Number(fuelForm.valorTotal);
    if (!fuelForm.busId) {
      showToast('Selecione um ônibus.', 'error');
      return;
    }
    if (!Number.isFinite(litros) || litros <= 0) {
      showToast('Informe a quantidade de litros.', 'error');
      return;
    }
    if (!Number.isFinite(valorTotal) || valorTotal < 0) {
      showToast('Informe um valor total válido.', 'error');
      return;
    }
    setSaving(true);
    try {
      await addFuelLog({
        busId: fuelForm.busId,
        data: fuelForm.data,
        kmAtual,
        litros,
        valorTotal,
        tanqueCheio: fuelForm.tanqueCheio,
        ...(fuelForm.posto.trim() ? { posto: fuelForm.posto.trim() } : {}),
        ...(fuelForm.motorista.trim() ? { motorista: fuelForm.motorista.trim() } : {}),
        ...(fuelForm.observacoes.trim() ? { observacoes: fuelForm.observacoes.trim() } : {}),
        origem: 'web',
      });
      setFuelModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao registrar abastecimento.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleKmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const kmAtual = Number(kmForm.kmAtual);
    if (!kmForm.busId) {
      showToast('Selecione um ônibus.', 'error');
      return;
    }
    setSaving(true);
    try {
      await addMileageLog({
        busId: kmForm.busId,
        data: kmForm.data,
        kmAtual,
        ...(kmForm.linhaId ? { linhaId: kmForm.linhaId } : {}),
        ...(kmForm.motorista.trim() ? { motorista: kmForm.motorista.trim() } : {}),
        ...(kmForm.observacoes.trim() ? { observacoes: kmForm.observacoes.trim() } : {}),
        origem: 'web',
      });
      setKmModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao registrar KM.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    if (tab === 'fuel') {
      exportToCsv(
        `abastecimentos-${todayISO()}.csv`,
        ['Data', 'Ônibus', 'KM Anterior', 'KM Atual', 'Litros', 'Valor Total', 'Valor/L', 'Consumo km/L', 'Posto', 'Motorista', 'Origem'],
        filteredFuel.map((f) => [
          f.data,
          f.busPrefixo || f.busId,
          f.kmAnterior,
          f.kmAtual,
          f.litros,
          f.valorTotal,
          f.valorLitro,
          f.consumoKmL ?? '',
          f.posto ?? '',
          f.motorista ?? '',
          f.origem,
        ])
      );
    } else {
      exportToCsv(
        `quilometragem-${todayISO()}.csv`,
        ['Data', 'Ônibus', 'KM Anterior', 'KM Atual', 'KM Percorrido', 'Motorista', 'Origem'],
        filteredKm.map((m) => [
          m.data,
          m.busPrefixo || m.busId,
          m.kmAnterior,
          m.kmAtual,
          m.kmPercorrido,
          m.motorista ?? '',
          m.origem,
        ])
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('fuel')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-md transition-colors cursor-pointer ${
                tab === 'fuel' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Fuel className="w-3.5 h-3.5" />
              Abastecimentos
            </button>
            <button
              type="button"
              onClick={() => setTab('mileage')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-md transition-colors cursor-pointer ${
                tab === 'mileage' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Gauge className="w-3.5 h-3.5" />
              Leituras de KM
            </button>
          </div>

          <select
            value={busFilter}
            onChange={(e) => setBusFilter(e.target.value)}
            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
          >
            <option value="">Todos os ônibus</option>
            {buses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.prefixo} · {b.placa}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center justify-center gap-2 px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
        >
          <Download className="w-4 h-4" />
          Exportar CSV
        </button>
      </div>

      {tab === 'fuel' && (
        <>
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-x-8 gap-y-2 text-sm">
            <div>
              <span className="text-xs text-slate-500 block">Registros</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">{filteredFuel.length}</span>
            </div>
            <div>
              <span className="text-xs text-slate-500 block">Litros abastecidos</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">{formatNumber(totalLitros, 1)} L</span>
            </div>
            <div>
              <span className="text-xs text-slate-500 block">Total gasto</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">{formatCurrency(totalValorFuel)}</span>
            </div>
          </div>

          {filteredFuel.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
              <Fuel className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-900">Nenhum abastecimento registrado</p>
              <p className="mt-1 text-xs text-slate-500">
                Lance um abastecimento para acompanhar litros, valor por litro e média de consumo km/L.
              </p>
            </div>
          ) : (
            <>
              <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                      <th className="py-3 px-4">Data</th>
                      <th className="py-3 px-4">Ônibus</th>
                      <th className="py-3 px-4 text-right">Odômetro</th>
                      <th className="py-3 px-4 text-right">Litros</th>
                      <th className="py-3 px-4 text-right">Valor total</th>
                      <th className="py-3 px-4 text-right">Média</th>
                      <th className="py-3 px-4">Origem</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredFuel.map((f) => (
                      <tr key={f.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700">
                          {formatDateBR(f.data)}
                        </td>
                        <td className="py-3 px-4 font-mono font-medium text-slate-900">
                          {f.busPrefixo || '—'}
                          {f.posto && <span className="block font-sans text-xs font-normal text-slate-500">{f.posto}</span>}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatKm(f.kmAtual)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatNumber(f.litros, 1)} L
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                          {formatCurrency(f.valorTotal)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {f.consumoKmL ? `${formatNumber(f.consumoKmL, 2)} km/L` : '—'}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500">
                          {f.origem === 'api_openbot'
                            ? 'OpenBot'
                            : f.origem === 'android'
                              ? 'Android'
                              : f.origem === 'planilha'
                                ? 'Planilha'
                                : 'Web'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden space-y-3">
                {filteredFuel.map((f) => (
                  <div key={f.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-sm text-slate-900">
                        {f.busPrefixo || 'Ônibus'}
                      </span>
                      <span className="font-mono tabular-nums text-xs text-slate-500">
                        {formatDateBR(f.data)}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-slate-100">
                      <div>
                        <span className="text-slate-500 block">Litros</span>
                        <span className="font-mono tabular-nums text-slate-900">{formatNumber(f.litros, 1)} L</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Média</span>
                        <span className="font-mono tabular-nums text-slate-900">
                          {f.consumoKmL ? `${formatNumber(f.consumoKmL, 2)}` : '—'}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-500 block">Valor</span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">
                          {formatCurrency(f.valorTotal)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {tab === 'mileage' && (
        <>
          {filteredKm.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
              <Gauge className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-900">Nenhuma leitura de KM registrada</p>
              <p className="mt-1 text-xs text-slate-500">
                Use o botão acima para lançar o fechamento de odômetro da garagem.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
              {filteredKm.map((m) => (
                <div key={m.id} className="px-4 py-3 flex items-center justify-between gap-4 text-sm">
                  <div className="min-w-0">
                    <p className="font-mono font-medium text-slate-900">
                      {m.busPrefixo || 'Ônibus'} · {formatDateBR(m.data)}
                    </p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {formatKm(m.kmAnterior)} → {formatKm(m.kmAtual)}
                      {m.motorista ? ` · ${m.motorista}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      +{formatKm(m.kmPercorrido)}
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      {m.origem === 'api_openbot' ? 'OpenBot' : m.origem === 'planilha' ? 'Planilha' : 'Web'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Modal Abastecimento */}
      <Modal
        open={fuelModalOpen}
        onClose={() => setFuelModalOpen(false)}
        title="Registrar abastecimento"
        subtitle={
          selectedFuelBus ? `Odômetro atual do ${selectedFuelBus.prefixo}: ${formatKm(selectedFuelBus.kmAtual)}` : ''
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setFuelModalOpen(false)}
              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="fuel-form"
              disabled={saving}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-[#1D4ED8] text-white text-sm font-medium hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Salvando...' : 'Salvar abastecimento'}
            </button>
          </>
        }
      >
        <form id="fuel-form" onSubmit={handleFuelSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Ônibus *</label>
            <select
              required
              value={fuelForm.busId}
              onChange={(e) => setFuelForm({ ...fuelForm, busId: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">Selecione...</option>
              {buses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.prefixo} · {b.placa} ({formatKm(b.kmAtual)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Data *</label>
            <input
              type="date"
              required
              value={fuelForm.data}
              onChange={(e) => setFuelForm({ ...fuelForm, data: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">KM atual no odômetro *</label>
            <input
              type="number"
              required
              min={selectedFuelBus?.kmAtual ?? 0}
              value={fuelForm.kmAtual}
              onChange={(e) => setFuelForm({ ...fuelForm, kmAtual: e.target.value })}
              placeholder={String((selectedFuelBus?.kmAtual ?? 0) + 100)}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Litros *</label>
            <input
              type="number"
              required
              min={0.1}
              step="0.01"
              value={fuelForm.litros}
              onChange={(e) => setFuelForm({ ...fuelForm, litros: e.target.value })}
              placeholder="Ex: 180.5"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Valor total (R$) *</label>
            <input
              type="number"
              required
              min={0}
              step="0.01"
              value={fuelForm.valorTotal}
              onChange={(e) => setFuelForm({ ...fuelForm, valorTotal: e.target.value })}
              placeholder="Ex: 1099.50"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Posto / Garagem</label>
            <input
              value={fuelForm.posto}
              onChange={(e) => setFuelForm({ ...fuelForm, posto: e.target.value })}
              placeholder="Opcional"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Motorista</label>
            <input
              value={fuelForm.motorista}
              onChange={(e) => setFuelForm({ ...fuelForm, motorista: e.target.value })}
              placeholder="Opcional"
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="sm:col-span-2 flex items-center gap-2">
            <input
              id="tanque-cheio"
              type="checkbox"
              checked={fuelForm.tanqueCheio}
              onChange={(e) => setFuelForm({ ...fuelForm, tanqueCheio: e.target.checked })}
              className="w-4 h-4 accent-[#1D4ED8]"
            />
            <label htmlFor="tanque-cheio" className="text-sm text-slate-700">
              Tanque cheio (habilita cálculo automático da média km/L)
            </label>
          </div>
        </form>
      </Modal>

      {/* Modal KM */}
      <Modal
        open={kmModalOpen}
        onClose={() => setKmModalOpen(false)}
        title="Registrar leitura de KM"
        subtitle={
          selectedKmBus ? `Odômetro atual do ${selectedKmBus.prefixo}: ${formatKm(selectedKmBus.kmAtual)}` : ''
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setKmModalOpen(false)}
              className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="km-form"
              disabled={saving}
              className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-lg bg-[#1D4ED8] text-white text-sm font-medium hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Salvando...' : 'Salvar leitura'}
            </button>
          </>
        }
      >
        <form id="km-form" onSubmit={handleKmSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Ônibus *</label>
            <select
              required
              value={kmForm.busId}
              onChange={(e) => setKmForm({ ...kmForm, busId: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">Selecione...</option>
              {buses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.prefixo} · {b.placa} ({formatKm(b.kmAtual)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Data *</label>
            <input
              type="date"
              required
              value={kmForm.data}
              onChange={(e) => setKmForm({ ...kmForm, data: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Novo KM *</label>
            <input
              type="number"
              required
              min={selectedKmBus?.kmAtual ?? 0}
              value={kmForm.kmAtual}
              onChange={(e) => setKmForm({ ...kmForm, kmAtual: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Linha</label>
            <select
              value={kmForm.linhaId}
              onChange={(e) => setKmForm({ ...kmForm, linhaId: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">Opcional</option>
              {lines.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.codigo} — {l.nome}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Motorista</label>
            <input
              value={kmForm.motorista}
              onChange={(e) => setKmForm({ ...kmForm, motorista: e.target.value })}
              className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
