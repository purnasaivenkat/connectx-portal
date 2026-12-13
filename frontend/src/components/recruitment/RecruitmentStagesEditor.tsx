import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import type { RecruitmentStage, RecruitmentStageType } from '@/types';
import {
  createStageDraft,
  normalizeStages,
  STAGE_TEMPLATES,
  STAGE_TYPE_PRESETS,
} from '@/utils/recruitmentStages';
import { Button } from '@/components/ui';

export function RecruitmentStagesEditor({
  driveId = 'draft',
  stages,
  onChange,
}: {
  driveId?: string;
  stages: RecruitmentStage[];
  onChange: (nextStages: RecruitmentStage[]) => void;
}) {
  const [selectedPresetType, setSelectedPresetType] =
    useState<RecruitmentStageType>('technical_interview');
  const [customRoundName, setCustomRoundName] = useState('');

  const applyTemplate = (templateId: string) => {
    const tpl = STAGE_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    const next = normalizeStages(
      driveId,
      tpl.stages.map((s, idx) => createStageDraft(driveId, s.stageName, s.stageType, idx + 1))
    );
    onChange(next);
  };

  const addPresetRound = () => {
    const preset = STAGE_TYPE_PRESETS.find((p) => p.type === selectedPresetType);
    const name =
      selectedPresetType === 'custom'
        ? customRoundName.trim() || `Custom Round ${stages.length + 1}`
        : preset?.label ?? 'Interview Round';
    const next = normalizeStages(driveId, [
      ...stages,
      createStageDraft(driveId, name, selectedPresetType, stages.length + 1),
    ]);
    onChange(next);
    if (selectedPresetType === 'custom') setCustomRoundName('');
  };

  const addCustomRound = () => {
    const trimmed = customRoundName.trim();
    if (!trimmed) return;
    const next = normalizeStages(driveId, [
      ...stages,
      createStageDraft(driveId, trimmed, 'custom', stages.length + 1),
    ]);
    onChange(next);
    setCustomRoundName('');
  };

  const renameStage = (stageId: string, stageName: string) => {
    onChange(stages.map((s) => (s.stageId === stageId ? { ...s, stageName } : s)));
  };

  const changeStageType = (stageId: string, stageType: RecruitmentStageType) => {
    onChange(stages.map((s) => (s.stageId === stageId ? { ...s, stageType } : s)));
  };

  const toggleActive = (stageId: string) => {
    onChange(stages.map((s) => (s.stageId === stageId ? { ...s, isActive: !s.isActive } : s)));
  };

  const moveStage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= stages.length) return;
    const copy = [...stages];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChange(normalizeStages(driveId, copy));
  };

  const removeStage = (stageId: string) => {
    if (stages.length <= 1) return;
    onChange(normalizeStages(driveId, stages.filter((s) => s.stageId !== stageId)));
  };

  return (
    <div className="space-y-3 rounded-xl border border-uai-border bg-uai-royal-tint/25 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-uai-navy">
            Company-Specific Recruitment Process ({stages.length} rounds)
          </p>
          <p className="text-[11px] text-slate-500">
            Add, rename, reorder, or remove rounds. The Recruitment Pipeline generates columns from this sequence.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {STAGE_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => applyTemplate(tpl.id)}
              className="rounded-md border border-uai-border bg-white px-2 py-1 text-[11px] font-medium text-uai-royal hover:bg-uai-royal-tint cursor-pointer"
            >
              {tpl.label}
            </button>
          ))}
        </div>
      </div>

      {/* Ordered List of Rounds */}
      <div className="space-y-2">
        {stages.map((stage, index) => (
          <div
            key={stage.stageId}
            className={`flex flex-wrap items-center gap-2 rounded-lg border bg-white px-2.5 py-2 ${
              stage.isActive ? 'border-uai-border' : 'border-dashed border-slate-300 opacity-65'
            }`}
          >
            <span className="inline-flex h-6 min-w-14 items-center justify-center rounded-md bg-uai-navy px-2 text-[11px] font-bold text-white">
              R{index + 1}
            </span>

            <input
              type="text"
              required
              value={stage.stageName}
              onChange={(e) => renameStage(stage.stageId, e.target.value)}
              className="min-w-40 flex-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-uai-navy focus:border-uai-royal focus:outline-none"
              placeholder="Round name"
            />

            <select
              value={stage.stageType}
              onChange={(e) =>
                changeStageType(stage.stageId, e.target.value as RecruitmentStageType)
              }
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700"
              aria-label={`Round ${index + 1} type`}
            >
              {STAGE_TYPE_PRESETS.map((p) => (
                <option key={p.type} value={p.type}>
                  {p.label}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={stage.isActive}
                onChange={() => toggleActive(stage.stageId)}
              />
              Active
            </label>

            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={index === 0}
                onClick={() => moveStage(index, -1)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                title="Move up"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={index === stages.length - 1}
                onClick={() => moveStage(index, 1)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                title="Move down"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={stages.length <= 1}
                onClick={() => removeStage(stage.stageId)}
                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                title="Delete round"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Add Preset or Custom Round Controls */}
      <div className="grid grid-cols-1 gap-2 border-t border-uai-border/70 pt-2.5 sm:grid-cols-2">
        <div className="flex gap-1.5">
          <select
            value={selectedPresetType}
            onChange={(e) => setSelectedPresetType(e.target.value as RecruitmentStageType)}
            className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          >
            {STAGE_TYPE_PRESETS.map((p) => (
              <option key={p.type} value={p.type}>
                {p.label}
              </option>
            ))}
          </select>
          <Button type="button" variant="outline" size="sm" onClick={addPresetRound}>
            <Plus className="h-3.5 w-3.5" /> Add Round
          </Button>
        </div>

        <div className="flex gap-1.5">
          <input
            type="text"
            value={customRoundName}
            onChange={(e) => setCustomRoundName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addCustomRound();
              }
            }}
            placeholder="Custom round name (e.g., Case Study)"
            className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!customRoundName.trim()}
            onClick={addCustomRound}
          >
            <Plus className="h-3.5 w-3.5" /> Custom
          </Button>
        </div>
      </div>
    </div>
  );
}
