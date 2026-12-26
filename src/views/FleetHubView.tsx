import React, { useEffect, useRef, useState } from 'react';
import { Bus, Route, Fuel, Wrench, FileSpreadsheet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { FleetHubTab } from '../types';
import { FleetView } from './FleetView';
import { LinesView } from './LinesView';
import { FuelMileageView } from './FuelMileageView';
import { MaintenanceView } from './MaintenanceView';
import { ImportView } from './ImportView';

interface FleetHubViewProps {
  activeTab: FleetHubTab;
  onTabChange: (tab: FleetHubTab) => void;
  openCreateSignal: number;
}

export const FleetHubView: React.FC<FleetHubViewProps> = ({
  activeTab,
  onTabChange,
  openCreateSignal,
}) => {
  const { role } = useAuth();
  const canImport = role !== 'mecanico';

  const [tabSignals, setTabSignals] = useState<Record<FleetHubTab, number>>({
    onibus: 0,
    linhas: 0,
    abastecimentos: 0,
    manutencoes: 0,
    importar: 0,
  });
  const lastGlobalSignalRef = useRef(openCreateSignal);

  useEffect(() => {
    if (openCreateSignal > lastGlobalSignalRef.current) {
      lastGlobalSignalRef.current = openCreateSignal;
      setTabSignals((prev) => ({
        ...prev,
        [activeTab]: (prev[activeTab] || 0) + 1,
      }));
    }
  }, [openCreateSignal, activeTab]);

  useEffect(() => {
    if (!canImport && activeTab === 'importar') {
      onTabChange('onibus');
    }
  }, [canImport, activeTab, onTabChange]);

  const tabs: { id: FleetHubTab; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'onibus', label: 'Ônibus', icon: Bus },
    { id: 'linhas', label: 'Linhas e Alocações', icon: Route },
    { id: 'abastecimentos', label: 'Abastecimentos & KM', icon: Fuel },
    { id: 'manutencoes', label: 'Manutenções', icon: Wrench },
    ...(canImport
      ? [{ id: 'importar' as const, label: 'Importar Planilhas', icon: FileSpreadsheet }]
      : []),
  ];

  return (
    <div className="space-y-5">
      <div className="hud-panel p-1.5 flex flex-wrap gap-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? 'bg-cyan-500 text-[#0B1017] font-semibold border border-cyan-400/45'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-slate-100 border border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'onibus' && <FleetView openCreateSignal={tabSignals.onibus} />}
      {activeTab === 'linhas' && <LinesView openCreateSignal={tabSignals.linhas} />}
      {activeTab === 'abastecimentos' && (
        <FuelMileageView openCreateSignal={tabSignals.abastecimentos} />
      )}
      {activeTab === 'manutencoes' && (
        <MaintenanceView openCreateSignal={tabSignals.manutencoes} />
      )}
      {activeTab === 'importar' && canImport && <ImportView />}
    </div>
  );
};
