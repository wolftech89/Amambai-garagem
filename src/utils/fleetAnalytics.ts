import type {
  Bus,
  BusLine,
  BusStatus,
  FinancialEntry,
  FuelLog,
  Maintenance,
  MileageLog,
} from '../types';

export interface BusAnalyticsRow {
  busId: string;
  prefixo: string;
  placa: string;
  modelo: string;
  status: BusStatus;
  linhaId: string;
  linhaLabel: string;
  kmAtual: number;
  litros: number;
  abastecimentosCount: number;
  manutencoesCount: number;
  mediaKmL: number;
  kmRodado: number;
  combustivel: number;
  manutencao: number;
  despesasExtras: number;
  custosTotais: number;
  receitas: number;
  saldo: number;
  custoPorKm: number;
}

export interface LineAnalyticsRow {
  linhaId: string;
  codigo: string;
  nome: string;
  trecho: string;
  ativa: boolean;
  veiculosCount: number;
  veiculosAtivos: number;
  kmRodado: number;
  litros: number;
  combustivel: number;
  manutencao: number;
  despesasExtras: number;
  custosTotais: number;
  receitas: number;
  saldo: number;
  custoPorKm: number;
}

export interface FleetAnalyticsTotals {
  passagens: number;
  contratos: number;
  entradas: number;
  despesasExtras: number;
  combustivel: number;
  manutencao: number;
  custosTotais: number;
  saldo: number;
  receitasPendentes: number;
  litros: number;
  kmRodado: number;
  custoPorKm: number;
  mediaGeralKmL: number;
}

export interface FleetAnalyticsResult {
  totals: FleetAnalyticsTotals;
  byBus: BusAnalyticsRow[];
  unallocatedBus: {
    combustivel: number;
    manutencao: number;
    despesasExtras: number;
    custosTotais: number;
    receitas: number;
    saldo: number;
  };
  byLine: LineAnalyticsRow[];
  unallocatedLine: LineAnalyticsRow;
  filteredFuel: FuelLog[];
  filteredMileage: MileageLog[];
  filteredMaint: Maintenance[];
  filteredFinance: FinancialEntry[];
}

export interface ComputeFleetAnalyticsInput {
  buses: Bus[];
  lines: BusLine[];
  fuelLogs: FuelLog[];
  mileageLogs: MileageLog[];
  maintenances: Maintenance[];
  financialEntries: FinancialEntry[];
  monthPrefix?: string;
  dateFrom?: string;
  dateTo?: string;
}

function matchesDateFilter(dateStr: string, monthPrefix?: string, dateFrom?: string, dateTo?: string): boolean {
  if (monthPrefix && !dateStr.startsWith(monthPrefix)) return false;
  if (dateFrom && dateStr < dateFrom) return false;
  if (dateTo && dateStr > dateTo) return false;
  return true;
}

export function computeFleetFinanceBreakdown({
  buses,
  lines,
  fuelLogs,
  mileageLogs,
  maintenances,
  financialEntries,
  monthPrefix,
  dateFrom,
  dateTo,
}: ComputeFleetAnalyticsInput): FleetAnalyticsResult {
  const busMap = new Map(buses.map((b) => [b.id, b]));
  const lineMap = new Map(lines.map((l) => [l.id, l]));

  const filteredFuel = fuelLogs.filter((f) => matchesDateFilter(f.data, monthPrefix, dateFrom, dateTo));
  const filteredMileage = mileageLogs.filter((m) => matchesDateFilter(m.data, monthPrefix, dateFrom, dateTo));
  const filteredMaint = maintenances.filter((m) => matchesDateFilter(m.data, monthPrefix, dateFrom, dateTo));
  const filteredFinance = financialEntries.filter((e) => matchesDateFilter(e.data, monthPrefix, dateFrom, dateTo));

  // Totais globais
  const passagens = filteredFinance
    .filter((e) => e.tipo === 'entrada_passagem')
    .reduce((a, e) => a + e.valor, 0);
  const contratos = filteredFinance
    .filter((e) => e.tipo === 'entrada_contrato')
    .reduce((a, e) => a + e.valor, 0);
  const entradas = passagens + contratos;
  const despesasExtras = filteredFinance
    .filter((e) => e.tipo === 'despesa_extra')
    .reduce((a, e) => a + e.valor, 0);
  const combustivel = filteredFuel.reduce((a, f) => a + f.valorTotal, 0);
  const manutencao = filteredMaint.reduce((a, m) => a + m.valor, 0);
  const custosTotais = combustivel + manutencao + despesasExtras;
  const saldo = entradas - custosTotais;
  const receitasPendentes = filteredFinance
    .filter((e) => e.tipo !== 'despesa_extra' && e.status === 'pendente')
    .reduce((a, e) => a + e.valor, 0);
  const litros = filteredFuel.reduce((a, f) => a + f.litros, 0);

  const consumos = filteredFuel
    .map((f) => f.consumoKmL)
    .filter((v): v is number => typeof v === 'number' && v > 0);
  const mediaGeralKmL = consumos.length ? consumos.reduce((a, b) => a + b, 0) / consumos.length : 0;

  // Agregação por veículo
  const byBus: BusAnalyticsRow[] = buses.map((bus) => {
    const bFuelLogs = filteredFuel.filter((f) => f.busId === bus.id);
    const bMileageLogs = filteredMileage.filter((m) => m.busId === bus.id);
    const bMaintLogs = filteredMaint.filter((m) => m.busId === bus.id);
    const bFin = filteredFinance.filter((e) => e.busId === bus.id);

    const bLitros = bFuelLogs.reduce((a, f) => a + f.litros, 0);
    const bCombustivel = bFuelLogs.reduce((a, f) => a + f.valorTotal, 0);
    const bManutencao = bMaintLogs.reduce((a, m) => a + m.valor, 0);
    const bDespExtras = bFin.filter((e) => e.tipo === 'despesa_extra').reduce((a, e) => a + e.valor, 0);
    const bReceitas = bFin.filter((e) => e.tipo !== 'despesa_extra').reduce((a, e) => a + e.valor, 0);
    const bCustos = bCombustivel + bManutencao + bDespExtras;

    const kmFuel = bFuelLogs.reduce((a, f) => a + Math.max(0, (f.kmAtual || 0) - (f.kmAnterior || 0)), 0);
    const kmMileage = bMileageLogs.reduce((a, m) => a + (m.kmPercorrido || 0), 0);
    const kmRodado = Math.max(kmFuel, kmMileage);

    const bConsumos = bFuelLogs
      .map((f) => f.consumoKmL)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    const mediaKmL = bConsumos.length ? bConsumos.reduce((a, b) => a + b, 0) / bConsumos.length : 0;

    const line = bus.linhaId ? lineMap.get(bus.linhaId) : undefined;

    return {
      busId: bus.id,
      prefixo: bus.prefixo,
      placa: bus.placa,
      modelo: `${bus.marca} ${bus.modelo}`.trim(),
      status: bus.status,
      linhaId: line?.id || '',
      linhaLabel: line ? `${line.codigo} · ${line.nome}` : 'Sem linha',
      kmAtual: bus.kmAtual || 0,
      litros: bLitros,
      abastecimentosCount: bFuelLogs.length,
      manutencoesCount: bMaintLogs.length,
      mediaKmL,
      kmRodado,
      combustivel: bCombustivel,
      manutencao: bManutencao,
      despesasExtras: bDespExtras,
      custosTotais: bCustos,
      receitas: bReceitas,
      saldo: bReceitas - bCustos,
      custoPorKm: kmRodado > 0 ? bCustos / kmRodado : 0,
    };
  });

  // Lançamentos sem veículo válido vinculado (para conciliação 100%)
  const orphanFuel = filteredFuel
    .filter((f) => !busMap.has(f.busId))
    .reduce((a, f) => a + f.valorTotal, 0);
  const orphanMaint = filteredMaint
    .filter((m) => !busMap.has(m.busId))
    .reduce((a, m) => a + m.valor, 0);
  const unallocFin = filteredFinance.filter((e) => !e.busId || !busMap.has(e.busId));
  const unallocExtra = unallocFin
    .filter((e) => e.tipo === 'despesa_extra')
    .reduce((a, e) => a + e.valor, 0);
  const unallocRec = unallocFin
    .filter((e) => e.tipo !== 'despesa_extra')
    .reduce((a, e) => a + e.valor, 0);
  const unallocCustos = orphanFuel + orphanMaint + unallocExtra;

  const unallocatedBus = {
    combustivel: orphanFuel,
    manutencao: orphanMaint,
    despesasExtras: unallocExtra,
    custosTotais: unallocCustos,
    receitas: unallocRec,
    saldo: unallocRec - unallocCustos,
  };

  // Agregação por linha
  const lineBuckets = new Map<string, LineAnalyticsRow>();
  for (const line of lines) {
    const allocatedBuses = buses.filter((b) => b.linhaId === line.id);
    lineBuckets.set(line.id, {
      linhaId: line.id,
      codigo: line.codigo,
      nome: line.nome,
      trecho: `${line.origem} → ${line.destino}`,
      ativa: line.ativa,
      veiculosCount: allocatedBuses.length,
      veiculosAtivos: allocatedBuses.filter((b) => b.status === 'ativo').length,
      kmRodado: 0,
      litros: 0,
      combustivel: 0,
      manutencao: 0,
      despesasExtras: 0,
      custosTotais: 0,
      receitas: 0,
      saldo: 0,
      custoPorKm: 0,
    });
  }

  const unallocatedBuses = buses.filter((b) => !b.linhaId || !lineMap.has(b.linhaId));
  const unallocatedLine: LineAnalyticsRow = {
    linhaId: '',
    codigo: 'GERAL',
    nome: 'Sem linha / Geral',
    trecho: 'Veículos ou lançamentos sem linha definida',
    ativa: true,
    veiculosCount: unallocatedBuses.length,
    veiculosAtivos: unallocatedBuses.filter((b) => b.status === 'ativo').length,
    kmRodado: 0,
    litros: 0,
    combustivel: 0,
    manutencao: 0,
    despesasExtras: 0,
    custosTotais: 0,
    receitas: 0,
    saldo: 0,
    custoPorKm: 0,
  };

  const getTargetBucket = (linhaId?: string, busId?: string): LineAnalyticsRow => {
    if (linhaId && lineBuckets.has(linhaId)) {
      return lineBuckets.get(linhaId)!;
    }
    if (busId) {
      const b = busMap.get(busId);
      if (b?.linhaId && lineBuckets.has(b.linhaId)) {
        return lineBuckets.get(b.linhaId)!;
      }
    }
    return unallocatedLine;
  };

  const kmFuelByLine = new Map<string, number>();
  const kmMileageByLine = new Map<string, number>();

  for (const f of filteredFuel) {
    const bucket = getTargetBucket(undefined, f.busId);
    bucket.combustivel += f.valorTotal;
    bucket.litros += f.litros;
    const key = bucket.linhaId;
    kmFuelByLine.set(key, (kmFuelByLine.get(key) || 0) + Math.max(0, (f.kmAtual || 0) - (f.kmAnterior || 0)));
  }

  for (const m of filteredMileage) {
    const bucket = getTargetBucket(m.linhaId, m.busId);
    const key = bucket.linhaId;
    kmMileageByLine.set(key, (kmMileageByLine.get(key) || 0) + (m.kmPercorrido || 0));
  }

  for (const m of filteredMaint) {
    const bucket = getTargetBucket(undefined, m.busId);
    bucket.manutencao += m.valor;
  }

  for (const e of filteredFinance) {
    const bucket = getTargetBucket(e.linhaId, e.busId);
    if (e.tipo === 'despesa_extra') {
      bucket.despesasExtras += e.valor;
    } else {
      bucket.receitas += e.valor;
    }
  }

  const finalizeLine = (row: LineAnalyticsRow) => {
    const kmF = kmFuelByLine.get(row.linhaId) || 0;
    const kmM = kmMileageByLine.get(row.linhaId) || 0;
    row.kmRodado = Math.max(kmF, kmM);
    row.custosTotais = row.combustivel + row.manutencao + row.despesasExtras;
    row.saldo = row.receitas - row.custosTotais;
    row.custoPorKm = row.kmRodado > 0 ? row.custosTotais / row.kmRodado : 0;
  };

  const byLine = Array.from(lineBuckets.values()).map((row) => {
    finalizeLine(row);
    return row;
  });
  finalizeLine(unallocatedLine);

  const kmRodadoGlobal = Math.max(
    filteredFuel.reduce((a, f) => a + Math.max(0, (f.kmAtual || 0) - (f.kmAnterior || 0)), 0),
    filteredMileage.reduce((a, m) => a + (m.kmPercorrido || 0), 0)
  );

  return {
    totals: {
      passagens,
      contratos,
      entradas,
      despesasExtras,
      combustivel,
      manutencao,
      custosTotais,
      saldo,
      receitasPendentes,
      litros,
      kmRodado: kmRodadoGlobal,
      custoPorKm: kmRodadoGlobal > 0 ? custosTotais / kmRodadoGlobal : 0,
      mediaGeralKmL,
    },
    byBus,
    unallocatedBus,
    byLine,
    unallocatedLine,
    filteredFuel,
    filteredMileage,
    filteredMaint,
    filteredFinance,
  };
}
