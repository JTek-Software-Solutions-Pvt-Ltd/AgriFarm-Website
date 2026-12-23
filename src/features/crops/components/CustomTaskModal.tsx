/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Loader2, Plus, X } from 'lucide-react';
import { CalendarTask, CalendarTaskPriority } from '../../../shared/types';
import { useTranslation } from '../../../shared/i18n';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import { setActiveTab, setAddFarmModalOpen } from '../../../app/store/uiSlice';
import {
  fetchFarmingDetails,
  fetchFarms,
  selectAuthUser,
  selectFarmsUi,
  selectIsAuthenticated,
} from '../../auth';
import {
  CALENDAR_CATEGORY_OPTIONS,
  CALENDAR_PRIORITY_OPTIONS,
} from '../services/cropCalendarApi';
import {
  clearCropCalendarErrors,
  createCalendarTask,
  selectCropCalendarUi,
} from '../store/cropCalendarSlice';
import {
  formatTime24To12,
  getLocalCurrentTimeHHMM,
  getLocalTodayIso,
  toIsoDateKey,
  validateScheduledDateTimeRange,
} from '../../../shared/utils/dateTime';

interface CustomTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddTask?: (task: CalendarTask) => void;
  onTaskCreated?: (task: CalendarTask) => void;
}

function getDefaultScheduleValues(now: Date = new Date()): {
  date: string;
  dueTime: string;
  toTime: string;
} {
  const hour = now.getHours();
  if (hour < 22) {
    const startH = hour + 1;
    const endH = Math.min(23, startH + 1);
    return {
      date: getLocalTodayIso(now),
      dueTime: `${String(startH).padStart(2, '0')}:00`,
      toTime: `${String(endH).padStart(2, '0')}:00`,
    };
  }
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return {
    date: toIsoDateKey(tomorrow),
    dueTime: '09:00',
    toTime: '10:00',
  };
}

function formatScheduledDisplayDate(dateStr: string, todayIso: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return dateStr;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const formatted = d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  return dateStr === todayIso ? `Today (${formatted})` : formatted;
}

export const CustomTaskModal: React.FC<CustomTaskModalProps> = ({
  isOpen,
  onClose,
  onAddTask,
  onTaskCreated,
}) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const {
    farms,
    farmsLoaded,
    farmsLoading,
    farmsError,
    farmingDetailsLoaded,
    farmingDetailsLoading,
    farmingDetailsError,
  } = useAppSelector(selectFarmsUi);
  const { adding, addError } = useAppSelector(selectCropCalendarUi);

  const farmingDetails = useMemo(
    () => (isAuthenticated && Array.isArray(user?.farmingDetails) ? user.farmingDetails : []),
    [isAuthenticated, user?.farmingDetails]
  );

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>('monitoring');
  const [priority, setPriority] = useState<CalendarTaskPriority>('normal');
  const [selectedFarmId, setSelectedFarmId] = useState<number>(0);
  const [selectedCropId, setSelectedCropId] = useState<number>(0);
  const [field, setField] = useState('Field 1 (Basmati Rice - 5.0 Acres)');
  const [taskDate, setTaskDate] = useState(() => getDefaultScheduleValues().date);
  const [dueTime, setDueTime] = useState(() => getDefaultScheduleValues().dueTime);
  const [toTime, setToTime] = useState(() => getDefaultScheduleValues().toTime);
  const [reminderDate, setReminderDate] = useState(() => getDefaultScheduleValues().date);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!isOpen || !isAuthenticated) return;
    if (!farmsLoaded && !farmsLoading && !farmsError) {
      dispatch(fetchFarms());
    }
    if (!farmingDetailsLoaded && !farmingDetailsLoading && !farmingDetailsError) {
      dispatch(fetchFarmingDetails());
    }
  }, [
    dispatch,
    farmingDetailsError,
    farmingDetailsLoaded,
    farmingDetailsLoading,
    farmsError,
    farmsLoaded,
    farmsLoading,
    isAuthenticated,
    isOpen,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const defaults = getDefaultScheduleValues();
    setTitle('');
    setCategory(isAuthenticated ? 'monitoring' : 'fertilizer');
    setPriority('normal');
    setTaskDate(defaults.date);
    setDueTime(defaults.dueTime);
    setToTime(defaults.toTime);
    setReminderDate(defaults.date);
    setDescription('');
    setScheduleError(null);
    dispatch(clearCropCalendarErrors());

    if (isAuthenticated) {
      const initialFarmId = farms[0]?.farm_id ?? 0;
      setSelectedFarmId(initialFarmId);
      const farmCrop = farmingDetails.find((d) => d.farm_id === initialFarmId)?.crop_id ?? 0;
      setSelectedCropId(farmCrop);
    }
  }, [isOpen, isAuthenticated, dispatch]);

  const farmCropList = useMemo(() => {
    if (!selectedFarmId) return [];
    const seen = new Set<number>();
    const list: Array<{ id: number; label: string; isPrimary: boolean }> = [];
    for (const detail of farmingDetails) {
      if (detail.farm_id === selectedFarmId && detail.crop_id > 0 && !seen.has(detail.crop_id)) {
        seen.add(detail.crop_id);
        list.push({
          id: detail.crop_id,
          label: detail.crop_name || `Crop #${detail.crop_id}`,
          isPrimary: detail.primary_crop === 1,
        });
      }
    }
    return list;
  }, [farmingDetails, selectedFarmId]);

  // Keep selectedFarmId / selectedCropId synced strictly with the user's farms & cultivated crops
  useEffect(() => {
    if (!isOpen || !isAuthenticated) return;
    if (selectedFarmId === 0 && farms.length > 0) {
      const nextFarmId = farms[0].farm_id;
      setSelectedFarmId(nextFarmId);
      const farmCrop = farmingDetails.find((d) => d.farm_id === nextFarmId)?.crop_id ?? 0;
      setSelectedCropId(farmCrop);
      return;
    }
    if (selectedFarmId > 0) {
      const validOnFarm = farmCropList.some((c) => c.id === selectedCropId);
      if (!validOnFarm) {
        setSelectedCropId(farmCropList[0]?.id ?? 0);
      }
    } else if (selectedCropId !== 0) {
      setSelectedCropId(0);
    }
  }, [
    farmCropList,
    farmingDetails,
    farms,
    isAuthenticated,
    isOpen,
    selectedCropId,
    selectedFarmId,
  ]);

  if (!isOpen) return null;

  const now = new Date();
  const todayIso = getLocalTodayIso(now);
  const nowHHMM = getLocalCurrentTimeHHMM(now);
  const isTodaySelected = taskDate === todayIso;
  const minFromTime = isTodaySelected ? nowHHMM : undefined;
  const minToTime = isTodaySelected
    ? dueTime && dueTime >= nowHHMM
      ? dueTime
      : nowHHMM
    : dueTime || undefined;

  const handleFarmChange = (nextFarmId: number) => {
    setSelectedFarmId(nextFarmId);
    setScheduleError(null);
    const matchingCrop = farmingDetails.find((d) => d.farm_id === nextFarmId);
    setSelectedCropId(matchingCrop && matchingCrop.crop_id > 0 ? matchingCrop.crop_id : 0);
  };

  const handleDateChange = (nextDate: string) => {
    setScheduleError(null);
    if (!nextDate) {
      setScheduleError('Please select a valid due date.');
      return;
    }
    if (nextDate < todayIso) {
      setScheduleError('Due date must be today or a future date.');
      return;
    }
    setTaskDate(nextDate);
    if (!reminderDate || reminderDate > nextDate) {
      setReminderDate(nextDate);
    }
    if (nextDate === todayIso) {
      const currentNow = getLocalCurrentTimeHHMM();
      let adjustedFrom = dueTime;
      if (!adjustedFrom || adjustedFrom < currentNow) {
        adjustedFrom = currentNow;
        setDueTime(adjustedFrom);
      }
      if (!isAuthenticated && toTime && toTime < adjustedFrom) {
        setToTime(adjustedFrom);
      }
    }
  };

  const handleDueTimeChange = (nextTime: string) => {
    setScheduleError(null);
    if (!nextTime) {
      setDueTime('');
      return;
    }
    const currentNow = getLocalCurrentTimeHHMM();
    if (taskDate === todayIso && nextTime < currentNow) {
      setScheduleError('Due time must be the current time or a future time.');
      return;
    }
    setDueTime(nextTime);
    if (!isAuthenticated && toTime && toTime < nextTime) {
      setToTime(nextTime);
    }
  };

  const handleToTimeChange = (nextTo: string) => {
    setScheduleError(null);
    if (!nextTo) {
      setToTime('');
      return;
    }
    const currentNow = getLocalCurrentTimeHHMM();
    if (taskDate === todayIso && nextTo < currentNow) {
      setScheduleError('To time must be the current time or a future time.');
      return;
    }
    if (dueTime && nextTo < dueTime) {
      setScheduleError('To time cannot be earlier than From time.');
      return;
    }
    setToTime(nextTo);
  };

  const handleReminderDateChange = (nextReminder: string) => {
    setScheduleError(null);
    if (!nextReminder) {
      setReminderDate('');
      return;
    }
    if (nextReminder < todayIso) {
      setScheduleError('Reminder date must be today or a future date.');
      return;
    }
    if (taskDate && nextReminder > taskDate) {
      setScheduleError('Reminder date cannot be after the due date.');
      return;
    }
    setReminderDate(nextReminder);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adding) return;

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setScheduleError('Please enter a task title.');
      return;
    }

    if (isAuthenticated) {
      if (!selectedFarmId || selectedFarmId <= 0) {
        setScheduleError('Please select a registered farm before adding a task.');
        return;
      }
      if (!selectedCropId || selectedCropId <= 0) {
        setScheduleError('Please select a crop for this task.');
        return;
      }

      const validationErr = validateScheduledDateTimeRange({
        date: taskDate,
        fromTime: dueTime,
        now: new Date(),
      });
      if (validationErr) {
        setScheduleError(validationErr);
        return;
      }

      if (reminderDate && reminderDate > taskDate) {
        setScheduleError('Reminder date cannot be after the due date.');
        return;
      }

      setScheduleError(null);
      try {
        await dispatch(
          createCalendarTask({
            farmId: selectedFarmId,
            cropId: selectedCropId,
            title: trimmedTitle,
            category: category.trim() || 'monitoring',
            priority,
            due_date: taskDate,
            ...(dueTime ? { due_time: dueTime } : {}),
            ...(reminderDate ? { reminder_date: reminderDate } : {}),
          })
        ).unwrap();
        setTitle('');
        setDescription('');
        setScheduleError(null);
        onClose();
      } catch (err) {
        setScheduleError(
          typeof err === 'string' && err
            ? err
            : err instanceof Error && err.message
              ? err.message
              : 'Unable to save calendar task.'
        );
      }
      return;
    }

    // Guest / unauthenticated preview fallback
    const validationErr = validateScheduledDateTimeRange({
      date: taskDate,
      fromTime: dueTime,
      toTime,
      now: new Date(),
    });
    if (validationErr) {
      setScheduleError(validationErr);
      return;
    }

    const displayDate = formatScheduledDisplayDate(taskDate, todayIso);
    const formattedRange = toTime
      ? `${formatTime24To12(dueTime)} – ${formatTime24To12(toTime)}`
      : formatTime24To12(dueTime);

    const guestCategory: CalendarTask['category'] =
      category === 'fertilizer' ||
      category === 'pest' ||
      category === 'irrigation' ||
      category === 'harvest'
        ? category
        : 'general';

    const newTask: CalendarTask = {
      id: `task-custom-${Date.now()}`,
      title: trimmedTitle,
      description: description.trim() || 'Custom farm operation recorded in SiraHub.',
      category: guestCategory,
      categoryLabel:
        guestCategory === 'fertilizer'
          ? 'Fertilizer Application'
          : guestCategory === 'pest'
            ? 'Crop Protection'
            : guestCategory === 'irrigation'
              ? 'Irrigation Cycle'
              : guestCategory === 'harvest'
                ? 'Harvesting Operation'
                : 'Field Operation',
      field,
      timing: `${displayDate} • ${formattedRange}`,
      dueDateLabel: taskDate === todayIso ? 'Due Today' : 'Scheduled',
      isCompleted: false,
      actionButtonText: t('calendar.markDone'),
    };

    if (onAddTask) onAddTask(newTask);
    if (onTaskCreated) onTaskCreated(newTask);
    setTitle('');
    setDescription('');
    setScheduleError(null);
    onClose();
  };

  const displayError = scheduleError || (isAuthenticated ? addError : null);
  const noFarmsAvailable = isAuthenticated && farmsLoaded && farms.length === 0;
  const noCropsAtAll =
    isAuthenticated && farmingDetailsLoaded && farmingDetails.length === 0;
  const noCropsOnSelectedFarm =
    isAuthenticated &&
    farmingDetailsLoaded &&
    selectedFarmId > 0 &&
    farmCropList.length === 0;
  const selectedFarmName =
    farms.find((f) => f.farm_id === selectedFarmId)?.farm_name || 'this farm';
  const showAddCropNotice = noCropsAtAll || noCropsOnSelectedFarm;
  const cannotSubmitTask = adding || noFarmsAvailable || showAddCropNotice;

  return (
    <div
      aria-modal="true"
      role="dialog"
      onClick={() => !adding && onClose()}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-[#dce7de] overflow-hidden max-h-[92vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#113e2e]" />
            <h3 className="font-bold font-serif text-base text-[#113e2e]">
              {t('modals.customTaskTitle')}
            </h3>
          </div>
          <button
            type="button"
            disabled={adding}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer disabled:opacity-50"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs overflow-y-auto">
          {(noFarmsAvailable || showAddCropNotice) && (
            <div className="space-y-2">
              {noFarmsAvailable && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-center justify-between gap-2">
                  <span>No farm added yet. Add a farm first before adding crops or tasks.</span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      dispatch(setActiveTab('my-crops'));
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#113e2e] text-white font-semibold whitespace-nowrap cursor-pointer shrink-0"
                  >
                    + Add Farm
                  </button>
                </div>
              )}

              {showAddCropNotice && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-center justify-between gap-2">
                  <span>
                    {noFarmsAvailable
                      ? 'No crops added yet. Add a farm first, then add your crops.'
                      : noCropsAtAll
                        ? 'No crops added yet. Add a crop to schedule calendar tasks.'
                        : `No crops added on ${selectedFarmName} yet. Add a crop to schedule tasks.`}
                  </span>
                  <button
                    type="button"
                    disabled={noFarmsAvailable}
                    title={noFarmsAvailable ? 'Add a farm first' : 'Add crop'}
                    onClick={() => {
                      onClose();
                      dispatch(setAddFarmModalOpen(true));
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#113e2e] text-white font-semibold whitespace-nowrap cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    + Add Crop
                  </button>
                </div>
              )}
            </div>
          )}

          <div>
            <label htmlFor="task-title" className="block font-semibold text-slate-700 mb-1.5">
              Task Title *
            </label>
            <input
              id="task-title"
              type="text"
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Check flower drop"
              className="w-full px-3 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm text-slate-900"
            />
          </div>

          {isAuthenticated ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="task-farm" className="block font-semibold text-slate-700 mb-1.5">
                    Farm *
                  </label>
                  <select
                    id="task-farm"
                    required
                    value={selectedFarmId}
                    disabled={farmsLoading || farms.length === 0}
                    onChange={(e) => handleFarmChange(Number(e.target.value))}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs text-slate-900 cursor-pointer disabled:opacity-60"
                  >
                    {farms.length === 0 ? (
                      <option value={0}>
                        {farmsLoading ? 'Loading farms...' : 'No farms registered'}
                      </option>
                    ) : (
                      farms.map((farm) => (
                        <option key={farm.farm_id} value={farm.farm_id}>
                          {farm.farm_name}
                          {farm.farm_holding ? ` (${farm.farm_holding} ${farm.farm_holding_unit || 'Acre'})` : ''}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label htmlFor="task-crop" className="block font-semibold text-slate-700 mb-1.5">
                    My Crop *
                  </label>
                  <select
                    id="task-crop"
                    required
                    value={selectedCropId}
                    disabled={farmingDetailsLoading || farmCropList.length === 0}
                    onChange={(e) => {
                      setSelectedCropId(Number(e.target.value));
                      setScheduleError(null);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs text-slate-900 cursor-pointer disabled:opacity-60"
                  >
                    {farmCropList.length === 0 ? (
                      <option value={0}>
                        {farmingDetailsLoading
                          ? 'Loading my crops...'
                          : farms.length === 0
                            ? 'Add a farm first'
                            : 'No crops on this farm'}
                      </option>
                    ) : (
                      farmCropList.map((c) => (
                        <option key={`farm-crop-${c.id}`} value={c.id}>
                          {c.label}
                          {c.isPrimary ? ' (Primary)' : ''}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="task-category" className="block font-semibold text-slate-700 mb-1.5">
                    Category *
                  </label>
                  <select
                    id="task-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs text-slate-900 cursor-pointer"
                  >
                    {CALENDAR_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="task-priority" className="block font-semibold text-slate-700 mb-1.5">
                    Priority
                  </label>
                  <select
                    id="task-priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as CalendarTaskPriority)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs text-slate-900 cursor-pointer"
                  >
                    {CALENDAR_PRIORITY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="task-date" className="block font-semibold text-slate-700 mb-1.5">
                    Due Date *
                  </label>
                  <input
                    id="task-date"
                    type="date"
                    required
                    min={todayIso}
                    value={taskDate}
                    onChange={(e) => handleDateChange(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs text-slate-900 tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="task-due-time" className="block font-semibold text-slate-700 mb-1.5">
                    Due Time
                  </label>
                  <input
                    id="task-due-time"
                    type="time"
                    min={minFromTime}
                    value={dueTime}
                    onChange={(e) => handleDueTimeChange(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs text-slate-900 tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="task-reminder-date" className="block font-semibold text-slate-700 mb-1.5">
                    Reminder Date
                  </label>
                  <input
                    id="task-reminder-date"
                    type="date"
                    min={todayIso}
                    max={taskDate || undefined}
                    value={reminderDate}
                    onChange={(e) => handleReminderDateChange(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs text-slate-900 tabular-nums"
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="task-category" className="block font-semibold text-slate-700 mb-1.5">
                    Category
                  </label>
                  <select
                    id="task-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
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
                    <option value="Field 1 (Basmati Rice - 5.0 Acres)">Field 1 (Paddy)</option>
                    <option value="Field 2 (Chilli - 3.0 Acres)">Field 2 (Chilli)</option>
                    <option value="Field 3 (Maize - 2.5 Acres)">Field 3 (Maize)</option>
                    <option value="Field 4 (Groundnut - 2.0 Acres)">Field 4 (Groundnut)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="task-date" className="block font-semibold text-slate-700 mb-1.5">
                    Date *
                  </label>
                  <input
                    id="task-date"
                    type="date"
                    required
                    min={todayIso}
                    value={taskDate}
                    onChange={(e) => handleDateChange(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs text-slate-900 tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="task-from-time" className="block font-semibold text-slate-700 mb-1.5">
                    From Time *
                  </label>
                  <input
                    id="task-from-time"
                    type="time"
                    required
                    min={minFromTime}
                    value={dueTime}
                    onChange={(e) => handleDueTimeChange(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs text-slate-900 tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="task-to-time" className="block font-semibold text-slate-700 mb-1.5">
                    To Time
                  </label>
                  <input
                    id="task-to-time"
                    type="time"
                    min={minToTime}
                    value={toTime}
                    onChange={(e) => handleToTimeChange(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs text-slate-900 tabular-nums"
                  />
                </div>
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
            </>
          )}

          {displayError && (
            <p
              role="alert"
              className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2"
            >
              {displayError}
            </p>
          )}

          <div className="pt-2 flex gap-2.5">
            <button
              type="button"
              disabled={adding}
              onClick={onClose}
              className="flex-1 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={cannotSubmitTask}
              className="flex-1 py-2.5 text-xs font-semibold text-white bg-[#113e2e] hover:bg-[#0a291f] rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>{adding ? 'Saving...' : t('calendar.addTask')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
