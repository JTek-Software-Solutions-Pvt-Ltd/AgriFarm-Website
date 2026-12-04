/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { X, Calendar, Plus } from 'lucide-react';
import { CalendarTask } from '../../../shared/types';
import { useTranslation } from '../../../shared/i18n';
import { useAppSelector } from '../../../app/store/hooks';
import { selectAuthUser, selectCropOptionsUi, selectIsAuthenticated } from '../../auth';
import { formatShortDateOffset } from '../../../shared/utils/dateTime';

interface CustomTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddTask?: (task: CalendarTask) => void;
  onTaskCreated?: (task: CalendarTask) => void;
}

export const CustomTaskModal: React.FC<CustomTaskModalProps> = ({
  isOpen,
  onClose,
  onAddTask,
  onTaskCreated,
}) => {
  const { t } = useTranslation();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const { crops: cropOptions } = useAppSelector(selectCropOptionsUi);

  const defaultTiming = `Tomorrow (${formatShortDateOffset(1, false)}) • 08:00 AM`;

  const primaryCropName = useMemo(() => {
    if (!isAuthenticated || !user?.cropId) return null;
    return cropOptions.find((c) => c.id === user.cropId)?.label ?? null;
  }, [cropOptions, isAuthenticated, user?.cropId]);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<'fertilizer' | 'pest' | 'irrigation' | 'harvest' | 'general'>('fertilizer');
  const [field, setField] = useState(() =>
    primaryCropName
      ? `Primary Parcel (${primaryCropName})`
      : 'Field 1 (Basmati Rice - 5.0 Acres)'
  );
  const [timing, setTiming] = useState(defaultTiming);
  const [description, setDescription] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const newTask: CalendarTask = {
      id: `task-custom-${Date.now()}`,
      title: title.trim(),
      description: description.trim() || 'Custom farm operation recorded in SiraHub.',
      category,
      categoryLabel:
        category === 'fertilizer'
          ? 'Fertilizer Application'
          : category === 'pest'
          ? 'Crop Protection'
          : category === 'irrigation'
          ? 'Irrigation Cycle'
          : category === 'harvest'
          ? 'Harvesting Operation'
          : 'Field Operation',
      field,
      timing: timing.trim() || defaultTiming,
      dueDateLabel: 'Scheduled',
      isCompleted: false,
      actionButtonText: t('calendar.markDone'),
    };

    if (onAddTask) onAddTask(newTask);
    if (onTaskCreated) onTaskCreated(newTask);
    setTitle('');
    setDescription('');
    setTiming(`Tomorrow (${formatShortDateOffset(1, false)}) • 08:00 AM`);
    onClose();
  };

  return (
    <div
      aria-modal="true"
      role="dialog"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-[#dce7de] overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#113e2e]" />
            <h3 className="font-bold font-serif text-base text-[#113e2e]">
              {t('modals.customTaskTitle')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          <div>
            <label htmlFor="task-title" className="block font-semibold text-slate-700 mb-1.5">
              Task Title *
            </label>
            <input
              id="task-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Zinc Sulphate Spray"
              className="w-full px-3 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm text-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-category" className="block font-semibold text-slate-700 mb-1.5">
                Category
              </label>
              <select
                id="task-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as typeof category)}
                className="w-full px-3 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs text-slate-900 cursor-pointer"
              >
                <option value="fertilizer">Fertilizer</option>
                <option value="pest">Crop Protection</option>
                <option value="irrigation">Irrigation</option>
                <option value="harvest">Harvesting</option>
                <option value="general">General</option>
              </select>
            </div>

            <div>
              <label htmlFor="task-field" className="block font-semibold text-slate-700 mb-1.5">
                Field
              </label>
              <select
                id="task-field"
                value={field}
                onChange={(e) => setField(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs text-slate-900 cursor-pointer"
              >
                {primaryCropName && (
                  <option value={`Primary Parcel (${primaryCropName})`}>
                    Primary ({primaryCropName})
                  </option>
                )}
                <option value="Field 1 (Basmati Rice - 5.0 Acres)">Field 1 (Paddy)</option>
                <option value="Field 2 (Chilli - 3.0 Acres)">Field 2 (Chilli)</option>
                <option value="Field 3 (Maize - 2.5 Acres)">Field 3 (Maize)</option>
                <option value="Field 4 (Groundnut - 2.0 Acres)">Field 4 (Groundnut)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="task-timing" className="block font-semibold text-slate-700 mb-1.5">
              When
            </label>
            <input
              id="task-timing"
              type="text"
              value={timing}
              onChange={(e) => setTiming(e.target.value)}
              placeholder="e.g. Tomorrow • 08:00 AM"
              className="w-full px-3 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="task-notes" className="block font-semibold text-slate-700 mb-1.5">
              Notes (optional)
            </label>
            <textarea
              id="task-notes"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Dosage or reminders..."
              className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm text-slate-900"
            />
          </div>

          <div className="pt-2 flex gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 text-xs font-semibold text-white bg-[#113e2e] hover:bg-[#0a291f] rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('calendar.addTask')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
