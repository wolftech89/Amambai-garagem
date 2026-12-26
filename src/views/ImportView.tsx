import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  FileSpreadsheet,
  Upload,
  Download,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import {
  normalizeSpreadsheetDate,
  parseBrazilianNumber,
  todayISO,
} from '../utils/format';
import { useToast } from '../components/Toast';

type ImportTarget =
  | 'buses'
  | 'lines'
  | 'fuel_logs'
  | 'mileage_logs'
  | 'maintenances'
  | 'financial_entries';

interface FieldSpec {
  key: string;
  label: string;
  required: boolean;
  hints: string[];
  sample: string | number;
}

const TARGET_CONFIG: Record<
  ImportTarget,
  { label: string; description: string; fields: FieldSpec[]; roles: string[] }
> = {
  buses: {
    label: 'Ônibus (Frota)',
    description: 'Cadastro inicial da frota com prefixo, placa, modelo e KM atual.',
    roles: ['admin_ti', 'gestor_frota'],
    fields: [
      { key: 'prefixo', label: 'Prefixo', required: true, hints: ['prefixo', 'carro', 'numero', 'onibus'], sample: 'AMB-01' },
      { key: 'placa', label: 'Placa', required: true, hints: ['placa'], sample: 'ABC1D23' },
      { key: 'marca', label: 'Marca', required: true, hints: ['marca', 'fabricante'], sample: 'Mercedes-Benz' },
      { key: 'modelo', label: 'Modelo', required: true, hints: ['modelo', 'carroceria'], sample: 'Marcopolo Viaggio' },
      { key: 'ano', label: 'Ano', required: true, hints: ['ano'], sample: 2022 },
      { key: 'capacidade', label: 'Capacidade', required: true, hints: ['capacidade', 'lugares', 'poltronas'], sample: 46 },
      { key: 'kmAtual', label: 'KM Atual', required: true, hints: ['km', 'odometro', 'quilometragem'], sample: 145200 },
      { key: 'status', label: 'Status (ativo/manutencao/inativo)', required: false, hints: ['status', 'situacao'], sample: 'ativo' },
      { key: 'chassi', label: 'Chassi', required: false, hints: ['chassi'], sample: '' },
    ],
  },
  lines: {
    label: 'Linhas',
    description: 'Rotas com código, origem, destino e distância em km.',
    roles: ['admin_ti', 'gestor_frota'],
    fields: [
      { key: 'codigo', label: 'Código', required: true, hints: ['codigo', 'cod', 'linha'], sample: 'L-01' },
      { key: 'nome', label: 'Nome da Linha', required: true, hints: ['nome', 'descricao', 'rota'], sample: 'Amambai — Campo Grande' },
      { key: 'origem', label: 'Origem', required: true, hints: ['origem', 'saida'], sample: 'Amambai' },
      { key: 'destino', label: 'Destino', required: true, hints: ['destino', 'chegada'], sample: 'Campo Grande' },
      { key: 'distanciaKm', label: 'Distância (km)', required: true, hints: ['distancia', 'km'], sample: 350 },
      { key: 'horarios', label: 'Horários', required: false, hints: ['horario', 'horarios'], sample: '06:00 / 18:00' },
    ],
  },
  fuel_logs: {
    label: 'Abastecimentos',
    description: 'Histórico de diesel com data, prefixo/placa do ônibus, litros, valor e KM.',
    roles: ['admin_ti', 'gestor_frota'],
    fields: [
      { key: 'busRef', label: 'Ônibus (Prefixo ou Placa)', required: true, hints: ['prefixo', 'placa', 'onibus', 'veiculo', 'carro'], sample: 'AMB-01' },
      { key: 'data', label: 'Data', required: true, hints: ['data'], sample: '24/12/2026' },
      { key: 'kmAtual', label: 'KM Atual', required: true, hints: ['km atual', 'odometro', 'km'], sample: 145850 },
      { key: 'litros', label: 'Litros', required: true, hints: ['litros', 'litro', 'qtd', 'quantidade'], sample: 180.5 },
      { key: 'valorTotal', label: 'Valor Total (R$)', required: true, hints: ['valor total', 'valor', 'total', 'custo'], sample: 1120.4 },
      { key: 'posto', label: 'Posto', required: false, hints: ['posto', 'fornecedor'], sample: 'Posto Central' },
      { key: 'motorista', label: 'Motorista', required: false, hints: ['motorista', 'condutor'], sample: 'João Silva' },
    ],
  },
  mileage_logs: {
    label: 'Leituras de KM',
    description: 'Histórico de odômetro por veículo.',
    roles: ['admin_ti', 'gestor_frota'],
    fields: [
      { key: 'busRef', label: 'Ônibus (Prefixo ou Placa)', required: true, hints: ['prefixo', 'placa', 'onibus', 'veiculo'], sample: 'AMB-01' },
      { key: 'data', label: 'Data', required: true, hints: ['data'], sample: '24/12/2026' },
      { key: 'kmAnterior', label: 'KM Anterior', required: false, hints: ['km anterior', 'inicial'], sample: 145200 },
      { key: 'kmAtual', label: 'KM Atual', required: true, hints: ['km atual', 'final', 'odometro', 'km'], sample: 145850 },
      { key: 'motorista', label: 'Motorista', required: false, hints: ['motorista'], sample: 'João Silva' },
    ],
  },
  maintenances: {
    label: 'Manutenções',
    description: 'Serviços feitos com data, tipo, descrição, KM e valor.',
    roles: ['admin_ti', 'gestor_frota'],
    fields: [
      { key: 'busRef', label: 'Ônibus (Prefixo ou Placa)', required: true, hints: ['prefixo', 'placa', 'onibus', 'veiculo'], sample: 'AMB-01' },
      { key: 'data', label: 'Data', required: true, hints: ['data'], sample: '20/12/2026' },
      { key: 'descricao', label: 'Descrição do serviço', required: true, hints: ['descricao', 'servico', 'manutencao'], sample: 'Troca de óleo e filtros' },
      { key: 'tipo', label: 'Tipo (preventiva/corretiva/pneu/eletrica/revisao)', required: false, hints: ['tipo'], sample: 'preventiva' },
      { key: 'kmNoServico', label: 'KM no Serviço', required: true, hints: ['km', 'odometro'], sample: 145500 },
      { key: 'valor', label: 'Valor (R$)', required: true, hints: ['valor', 'total', 'custo'], sample: 1850.0 },
      { key: 'fornecedorOficina', label: 'Oficina', required: false, hints: ['oficina', 'fornecedor'], sample: 'Oficina Diesel MS' },
      { key: 'pecas', label: 'Peças', required: false, hints: ['pecas', 'material'], sample: 'Filtro óleo + 20L óleo' },
    ],
  },
  financial_entries: {
    label: 'Entradas e Despesas',
    description: 'Receitas de passagens, contratos e despesas extras.',
    roles: ['admin_ti', 'gestor'],
    fields: [
      { key: 'tipo', label: 'Tipo (passagem/contrato/despesa)', required: true, hints: ['tipo'], sample: 'entrada_passagem' },
      { key: 'categoria', label: 'Categoria', required: true, hints: ['categoria'], sample: 'Passagens' },
      { key: 'descricao', label: 'Descrição', required: true, hints: ['descricao', 'historico'], sample: 'Passagens dezembro' },
      { key: 'data', label: 'Data', required: true, hints: ['data'], sample: '24/12/2026' },
      { key: 'valor', label: 'Valor (R$)', required: true, hints: ['valor', 'total'], sample: 15400.0 },
      { key: 'busRef', label: 'Ônibus (opcional)', required: false, hints: ['prefixo', 'placa', 'onibus'], sample: '' },
    ],
  },
};

function stripAccents(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export const ImportView: React.FC = () => {
  const { role } = useAuth();
  const { buses, bulkImport } = useData();
  const { showToast } = useToast();

  const availableTargets = (Object.keys(TARGET_CONFIG) as ImportTarget[]).filter(
    (k) => role && TARGET_CONFIG[k].roles.includes(role)
  );

  const [target, setTarget] = useState<ImportTarget>(availableTargets[0] || 'buses');
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [importing, setImporting] = useState(false);
  const [importedCount, setImportedCount] = useState<number | null>(null);

  const cfg = TARGET_CONFIG[target];

  const findBus = (ref: unknown) => {
    const clean = String(ref || '').trim().toUpperCase();
    if (!clean) return null;
    return (
      buses.find((b) => b.prefixo.toUpperCase() === clean) ||
      buses.find((b) => b.placa.toUpperCase().replace(/[^A-Z0-9]/g, '') === clean.replace(/[^A-Z0-9]/g, '')) ||
      null
    );
  };

  const handleDownloadTemplate = (t: ImportTarget) => {
    const conf = TARGET_CONFIG[t];
    const headerRow = conf.fields.map((f) => f.label);
    const sampleRow = conf.fields.map((f) => f.sample);
    const ws = XLSX.utils.aoa_to_sheet([headerRow, sampleRow]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Modelo');
    XLSX.writeFile(wb, `modelo-amambai-${t}.xlsx`);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) {
        showToast('Planilha sem abas válidas.', 'error');
        return;
      }
      const ws = wb.Sheets[firstSheet];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
      if (rows.length === 0) {
        showToast('Nenhuma linha de dados encontrada na planilha.', 'error');
        return;
      }
      const cols = Object.keys(rows[0]);
      setFileName(file.name);
      setHeaders(cols);
      setRawRows(rows);

      // Auto-map columns by matching Portuguese keywords
      const autoMap: Record<string, string> = {};
      for (const field of cfg.fields) {
        const matched = cols.find((col) => {
          const nc = stripAccents(col);
          return field.hints.some((h) => nc.includes(stripAccents(h)));
        });
        if (matched) autoMap[field.key] = matched;
      }
      setMapping(autoMap);
      setImportedCount(null);
      setStep(2);
    } catch {
      showToast('Erro ao ler arquivo. Use .xlsx, .xls ou .csv válido.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const processed = useMemo(() => {
    const valid: Record<string, unknown>[] = [];
    const errors: { line: number; reason: string }[] = [];
    const existingPlates = new Set(buses.map((b) => b.placa.toUpperCase()));

    rawRows.forEach((raw, idx) => {
      const lineNum = idx + 2;
      const getVal = (key: string) => (mapping[key] ? raw[mapping[key]] : '');

      if (target === 'buses') {
        const prefixo = String(getVal('prefixo') || '').trim();
        const placa = String(getVal('placa') || '').trim().toUpperCase();
        const marca = String(getVal('marca') || '').trim();
        const modelo = String(getVal('modelo') || '').trim();
        const ano = Math.round(parseBrazilianNumber(getVal('ano')));
        const capacidade = Math.round(parseBrazilianNumber(getVal('capacidade')));
        const kmAtual = parseBrazilianNumber(getVal('kmAtual'));
        const statusRaw = stripAccents(String(getVal('status') || 'ativo'));
        const status = statusRaw.includes('manu')
          ? 'manutencao'
          : statusRaw.includes('ina') || statusRaw.includes('par')
            ? 'inativo'
            : 'ativo';

        if (!prefixo || !placa || !marca || !modelo) {
          errors.push({ line: lineNum, reason: 'Prefixo, placa, marca ou modelo ausente.' });
          return;
        }
        if (existingPlates.has(placa)) {
          errors.push({ line: lineNum, reason: `Placa ${placa} já cadastrada (duplicidade).` });
          return;
        }
        if (!Number.isFinite(ano) || ano < 1970 || ano > 2035) {
          errors.push({ line: lineNum, reason: 'Ano inválido.' });
          return;
        }
        if (!Number.isFinite(capacidade) || capacidade < 1) {
          errors.push({ line: lineNum, reason: 'Capacidade inválida.' });
          return;
        }
        if (!Number.isFinite(kmAtual) || kmAtual < 0) {
          errors.push({ line: lineNum, reason: 'KM atual inválido.' });
          return;
        }
        existingPlates.add(placa);
        valid.push({
          prefixo,
          placa,
          marca,
          modelo,
          ano,
          capacidade,
          kmAtual,
          status,
          chassi: String(getVal('chassi') || '').trim() || undefined,
        });
        return;
      }

      if (target === 'lines') {
        const codigo = String(getVal('codigo') || '').trim();
        const nome = String(getVal('nome') || '').trim();
        const origem = String(getVal('origem') || '').trim();
        const destino = String(getVal('destino') || '').trim();
        const distanciaKm = parseBrazilianNumber(getVal('distanciaKm'));
        if (!codigo || !nome || !origem || !destino || !Number.isFinite(distanciaKm) || distanciaKm < 0) {
          errors.push({ line: lineNum, reason: 'Campos obrigatórios da linha ausentes ou distância inválida.' });
          return;
        }
        valid.push({
          codigo,
          nome,
          origem,
          destino,
          distanciaKm,
          horarios: String(getVal('horarios') || '').trim() || undefined,
          ativa: true,
        });
        return;
      }

      if (target === 'fuel_logs') {
        const bus = findBus(getVal('busRef'));
        if (!bus) {
          errors.push({ line: lineNum, reason: `Ônibus "${String(getVal('busRef'))}" não encontrado na frota.` });
          return;
        }
        const data = normalizeSpreadsheetDate(getVal('data'));
        const kmAtual = parseBrazilianNumber(getVal('kmAtual'));
        const litros = parseBrazilianNumber(getVal('litros'));
        const valorTotal = parseBrazilianNumber(getVal('valorTotal'));
        if (!data || !Number.isFinite(kmAtual) || !Number.isFinite(litros) || litros <= 0 || !Number.isFinite(valorTotal) || valorTotal < 0) {
          errors.push({ line: lineNum, reason: 'Data, KM, litros ou valor inválido.' });
          return;
        }
        valid.push({
          busId: bus.id,
          busPrefixo: bus.prefixo,
          data,
          kmAnterior: kmAtual,
          kmAtual,
          litros,
          valorTotal,
          valorLitro: Number((valorTotal / litros).toFixed(3)),
          tanqueCheio: true,
          posto: String(getVal('posto') || '').trim() || undefined,
          motorista: String(getVal('motorista') || '').trim() || undefined,
        });
        return;
      }

      if (target === 'mileage_logs') {
        const bus = findBus(getVal('busRef'));
        if (!bus) {
          errors.push({ line: lineNum, reason: `Ônibus "${String(getVal('busRef'))}" não encontrado.` });
          return;
        }
        const data = normalizeSpreadsheetDate(getVal('data'));
        const kmAtual = parseBrazilianNumber(getVal('kmAtual'));
        const kmAntRaw = parseBrazilianNumber(getVal('kmAnterior'));
        const kmAnterior = Number.isFinite(kmAntRaw) && kmAntRaw <= kmAtual ? kmAntRaw : kmAtual;
        if (!data || !Number.isFinite(kmAtual) || kmAtual < 0) {
          errors.push({ line: lineNum, reason: 'Data ou KM atual inválido.' });
          return;
        }
        valid.push({
          busId: bus.id,
          busPrefixo: bus.prefixo,
          data,
          kmAnterior,
          kmAtual,
          kmPercorrido: Math.max(0, kmAtual - kmAnterior),
          motorista: String(getVal('motorista') || '').trim() || undefined,
        });
        return;
      }

      if (target === 'maintenances') {
        const bus = findBus(getVal('busRef'));
        if (!bus) {
          errors.push({ line: lineNum, reason: `Ônibus "${String(getVal('busRef'))}" não encontrado.` });
          return;
        }
        const data = normalizeSpreadsheetDate(getVal('data'));
        const descricao = String(getVal('descricao') || '').trim();
        const kmNoServico = parseBrazilianNumber(getVal('kmNoServico'));
        const valor = parseBrazilianNumber(getVal('valor'));
        const tipoRaw = stripAccents(String(getVal('tipo') || 'preventiva'));
        const tipo = tipoRaw.includes('corre')
          ? 'corretiva'
          : tipoRaw.includes('pneu')
            ? 'pneu'
            : tipoRaw.includes('elet')
              ? 'eletrica'
              : tipoRaw.includes('revi')
                ? 'revisao'
                : tipoRaw.includes('funil')
                  ? 'funilaria'
                  : 'preventiva';

        if (!data || descricao.length < 2 || !Number.isFinite(kmNoServico) || !Number.isFinite(valor) || valor < 0) {
          errors.push({ line: lineNum, reason: 'Data, descrição, KM ou valor inválido.' });
          return;
        }
        valid.push({
          busId: bus.id,
          busPrefixo: bus.prefixo,
          data,
          tipo,
          descricao,
          kmNoServico,
          valor,
          status: 'concluida',
          fornecedorOficina: String(getVal('fornecedorOficina') || '').trim() || undefined,
          pecas: String(getVal('pecas') || '').trim() || undefined,
        });
        return;
      }

      if (target === 'financial_entries') {
        const data = normalizeSpreadsheetDate(getVal('data'));
        const descricao = String(getVal('descricao') || '').trim();
        const categoria = String(getVal('categoria') || 'Geral').trim();
        const valor = parseBrazilianNumber(getVal('valor'));
        const tipoRaw = stripAccents(String(getVal('tipo') || ''));
        const tipo = tipoRaw.includes('contr')
          ? 'entrada_contrato'
          : tipoRaw.includes('desp') || tipoRaw.includes('saida')
            ? 'despesa_extra'
            : 'entrada_passagem';
        const bus = getVal('busRef') ? findBus(getVal('busRef')) : null;
        if (!data || descricao.length < 2 || !Number.isFinite(valor) || valor < 0) {
          errors.push({ line: lineNum, reason: 'Data, descrição ou valor inválido.' });
          return;
        }
        valid.push({
          tipo,
          categoria,
          descricao,
          data,
          valor,
          status: 'confirmado',
          busId: bus?.id || undefined,
        });
      }
    });

    return { valid, errors };
  }, [rawRows, mapping, target, buses]);

  const handleConfirmImport = async () => {
    if (processed.valid.length === 0) return;
    setImporting(true);
    try {
      const count = await bulkImport(target, processed.valid);
      setImportedCount(count);
      setStep(3);
      showToast(`${count} registro(s) importado(s) com sucesso.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Falha na importação em lote.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const reset = () => {
    setStep(1);
    setFileName('');
    setHeaders([]);
    setRawRows([]);
    setMapping({});
    setImportedCount(null);
  };

  return (
    <div className="space-y-6">
      {/* Indicador de etapas simples */}
      <div className="flex items-center gap-3 text-xs font-medium text-slate-400 flex-wrap">
        <span className={step === 1 ? 'text-cyan-300 font-semibold' : ''}>1. Escolher destino e arquivo</span>
        <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
        <span className={step === 2 ? 'text-cyan-300 font-semibold' : ''}>2. Mapear colunas e validar</span>
        <ArrowRight className="w-3.5 h-3.5 text-slate-300" />
        <span className={step === 3 ? 'text-cyan-300 font-semibold' : ''}>3. Concluído</span>
      </div>

      {step === 1 && (
        <div className="hud-panel p-5 sm:p-6 space-y-6">
          <div>
            <h2 className="text-base font-semibold text-white">1. O que você deseja importar?</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Aceita arquivos Excel (.xlsx, .xls) ou CSV com datas brasileiras (DD/MM/AAAA) e valores em R$.
            </p>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {availableTargets.map((key) => {
                const item = TARGET_CONFIG[key];
                const selected = target === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTarget(key)}
                    className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                      selected
                        ? 'border-cyan-400 bg-cyan-500/10'
                        : 'border-cyan-500/20 hover:border-cyan-400/40 bg-[#141A23]'
                    }`}
                  >
                    <p className="text-sm font-semibold text-slate-100">{item.label}</p>
                    <p className="mt-1 text-xs text-slate-400 leading-relaxed">{item.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-cyan-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => handleDownloadTemplate(target)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-sm font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Baixar modelo ({cfg.label})
            </button>

            <label className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm font-medium hover:bg-cyan-400 cursor-pointer">
              <Upload className="w-4 h-4" />
              Selecionar planilha (.xlsx / .csv)
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => void handleFileChange(e)}
                className="sr-only"
              />
            </label>
          </div>

          {(target === 'fuel_logs' || target === 'mileage_logs' || target === 'maintenances') &&
            buses.length === 0 && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-950/40 border border-amber-500/35 text-xs text-amber-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span>
                  Importante: importe primeiro a planilha de <strong>Ônibus (Frota)</strong> para vincular automaticamente os registros pelo prefixo ou placa.
                </span>
              </div>
            )}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div className="hud-panel p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Mapear colunas · {cfg.label}
                </h2>
                <p className="text-xs text-slate-400">
                  Arquivo: <span className="font-mono">{fileName}</span> ({rawRows.length} linha(s) lidas)
                </p>
              </div>
              <button
                type="button"
                onClick={reset}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-cyan-100 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Trocar arquivo
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2 border-t border-slate-800/80">
              {cfg.fields.map((field) => (
                <div key={field.key}>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    {field.label} {field.required && <span className="text-rose-400">*</span>}
                  </label>
                  <select
                    value={mapping[field.key] || ''}
                    onChange={(e) => setMapping({ ...mapping, [field.key]: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-cyan-500/25 bg-[#141A23] text-xs text-slate-200"
                  >
                    <option value="">Ignorar coluna</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>

          <div className="hud-panel p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-6 text-sm">
              <div>
                <span className="text-xs text-slate-400 block">Prontas para importar</span>
                <span className="font-mono tabular-nums font-semibold text-emerald-400">
                  {processed.valid.length}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-400 block">Com erro / ignoradas</span>
                <span className="font-mono tabular-nums font-semibold text-amber-400">
                  {processed.errors.length}
                </span>
              </div>
            </div>

            {processed.errors.length > 0 && (
              <div className="max-h-40 overflow-y-auto border border-amber-500/35 bg-amber-950/40 rounded-lg p-3 space-y-1 text-xs text-amber-100">
                {processed.errors.slice(0, 20).map((err, i) => (
                  <p key={i} className="font-mono">
                    Linha {err.line}: {err.reason}
                  </p>
                ))}
                {processed.errors.length > 20 && (
                  <p className="text-amber-300">+ {processed.errors.length - 20} linha(s) com alerta.</p>
                )}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-slate-800/80">
              <button
                type="button"
                onClick={reset}
                className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-lg border border-cyan-500/25 bg-[#141A23] text-sm font-medium text-slate-300 hover:bg-cyan-500/10 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={importing || processed.valid.length === 0}
                onClick={() => void handleConfirmImport()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm font-medium hover:bg-cyan-400 disabled:opacity-60 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                {importing
                  ? 'Importando...'
                  : `Importar ${processed.valid.length} registro(s)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="hud-panel p-8 text-center">
          <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-white">Importação concluída</h2>
          <p className="mt-1.5 text-sm text-slate-400">
            <strong className="font-mono">{importedCount}</strong> registro(s) foram gravados em{' '}
            <strong>{cfg.label}</strong> e já estão sincronizados na nuvem.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mt-5 px-5 py-2.5 min-h-[44px] rounded-lg bg-cyan-500 text-slate-950 font-semibold border border-cyan-400/70 text-sm font-medium hover:bg-cyan-400 cursor-pointer"
          >
            Importar outra planilha
          </button>
        </div>
      )}
    </div>
  );
};
