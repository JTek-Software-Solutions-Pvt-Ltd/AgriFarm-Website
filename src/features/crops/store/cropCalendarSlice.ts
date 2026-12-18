/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createAsyncThunk, createSelector, createSlice, PayloadAction } from '@reduxjs/toolkit';
import {
  AddCalendarTaskPayload,
  CropCalendarTaskRecord,
  CropOptionItem,
  FarmRecord,
  ListCalendarTasksQuery,
  UserProfile,
} from '../../../shared/types';
import {
  addCalendarTaskApi,
  buildCalendarTaskQueryString,
  deleteCalendarTaskApi,
  listCalendarTasksApi,
  normalizeCalendarTaskQuery,
} from '../services/cropCalendarApi';
import { deleteFarm, logout } from '../../auth/store/authSlice';

export interface CropCalendarState {
  tasks: CropCalendarTaskRecord[];
  activeQuery: ListCalendarTasksQuery;
  lastQueryKey: string | null;
  inFlightQueryKey: string | null;
  loading: boolean;
  loaded: boolean;
  error: string | null;
  adding: boolean;
  addError: string | null;
  deletingTaskId: number | null;
  deleteError: string | null;
  completedTaskIds: number[];
}

const initialState: CropCalendarState = {
  tasks: [],
  activeQuery: {},
  lastQueryKey: null,
  inFlightQueryKey: null,
  loading: false,
  loaded: false,
  error: null,
  adding: false,
  addError: null,
  deletingTaskId: null,
  deleteError: null,
  completedTaskIds: [],
};

function sortCalendarTasks(tasks: CropCalendarTaskRecord[]): CropCalendarTaskRecord[] {
  return [...tasks].sort((a, b) => {
    const dateCmp = (a.due_date || '').localeCompare(b.due_date || '');
    if (dateCmp !== 0) return dateCmp;
    const timeCmp = (a.due_time || '').localeCompare(b.due_time || '');
    if (timeCmp !== 0) return timeCmp;
    return b.task_id - a.task_id;
  });
}

function taskMatchesQuery(task: CropCalendarTaskRecord, query: ListCalendarTasksQuery): boolean {
  if (query.farmId !== undefined && task.farm_id !== query.farmId) return false;
  if (query.cropId !== undefined && task.crop_id !== query.cropId) return false;
  if (query.priority && String(task.priority).toLowerCase() !== query.priority) return false;
  if (query.fromDate && task.due_date && task.due_date < query.fromDate) return false;
  if (query.toDate && task.due_date && task.due_date > query.toDate) return false;
  return true;
}

interface AuthSliceSnapshot {
  isAuthenticated: boolean;
  farms: FarmRecord[];
  crops: CropOptionItem[];
  user: UserProfile | null;
}

export const fetchCalendarTasks = createAsyncThunk<
  { tasks: CropCalendarTaskRecord[]; query: ListCalendarTasksQuery; queryKey: string },
  { query?: ListCalendarTasksQuery; force?: boolean } | void,
  { state: { cropCalendar: CropCalendarState; auth: AuthSliceSnapshot }; rejectValue: string }
>(
  'cropCalendar/fetchTasks',
  async (arg, { rejectWithValue, signal }) => {
    const cleanQuery = normalizeCalendarTaskQuery(arg && 'query' in arg ? arg.query : undefined);
    const queryKey = buildCalendarTaskQueryString(cleanQuery);
    try {
      const tasks = await listCalendarTasksApi(cleanQuery, signal);
      return { tasks, query: cleanQuery, queryKey };
    } catch (err) {
      return rejectWithValue(
        err instanceof Error && err.message ? err.message : 'Unable to fetch calendar tasks.'
      );
    }
  },
  {
    condition: (arg, { getState }) => {
      const { auth, cropCalendar } = getState();
      if (!auth.isAuthenticated) return false;
      const force = Boolean(arg && 'force' in arg && arg.force);
      const cleanQuery = normalizeCalendarTaskQuery(arg && 'query' in arg ? arg.query : undefined);
      const queryKey = buildCalendarTaskQueryString(cleanQuery);
      if (cropCalendar.inFlightQueryKey === queryKey) {
        return false;
      }
      if (
        !force &&
        cropCalendar.loaded &&
        cropCalendar.lastQueryKey === queryKey &&
        !cropCalendar.error
      ) {
        return false;
      }
      return true;
    },
  }
);

export const createCalendarTask = createAsyncThunk<
  CropCalendarTaskRecord,
  AddCalendarTaskPayload,
  { state: { cropCalendar: CropCalendarState; auth: AuthSliceSnapshot }; rejectValue: string }
>('cropCalendar/createTask', async (payload, { getState, rejectWithValue }) => {
  const { auth } = getState();
  const farmName = auth.farms.find((f) => f.farm_id === payload.farmId)?.farm_name;
  const cropName =
    auth.user?.farmingDetails?.find((d) => d.crop_id === payload.cropId)?.crop_name ||
    auth.crops.find((c) => c.id === payload.cropId)?.label;

  try {
    return await addCalendarTaskApi(payload, { farmName, cropName });
  } catch (err) {
    return rejectWithValue(
      err instanceof Error && err.message ? err.message : 'Unable to add calendar task.'
    );
  }
});

export const removeCalendarTask = createAsyncThunk<
  number,
  number,
  { state: { cropCalendar: CropCalendarState }; rejectValue: string }
>('cropCalendar/removeTask', async (taskId, { rejectWithValue }) => {
  try {
    return await deleteCalendarTaskApi(taskId);
  } catch (err) {
    return rejectWithValue(
      err instanceof Error && err.message ? err.message : 'Unable to delete calendar task.'
    );
  }
});

const cropCalendarSlice = createSlice({
  name: 'cropCalendar',
  initialState,
  reducers: {
    clearCropCalendarErrors(state) {
      state.error = null;
      state.addError = null;
      state.deleteError = null;
    },
    toggleApiTaskCompletion(state, action: PayloadAction<number>) {
      const id = action.payload;
      if (state.completedTaskIds.includes(id)) {
        state.completedTaskIds = state.completedTaskIds.filter((item) => item !== id);
      } else {
        state.completedTaskIds.push(id);
      }
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchCalendarTasks.pending, (state, action) => {
        const cleanQuery = normalizeCalendarTaskQuery(
          action.meta.arg && 'query' in action.meta.arg ? action.meta.arg.query : undefined
        );
        state.loading = true;
        state.error = null;
        state.activeQuery = cleanQuery;
        state.inFlightQueryKey = buildCalendarTaskQueryString(cleanQuery);
      })
      .addCase(fetchCalendarTasks.fulfilled, (state, action) => {
        state.loading = false;
        state.loaded = true;
        state.error = null;
        state.tasks = action.payload.tasks;
        state.activeQuery = action.payload.query;
        state.lastQueryKey = action.payload.queryKey;
        state.inFlightQueryKey = null;
      })
      .addCase(fetchCalendarTasks.rejected, (state, action) => {
        state.loading = false;
        state.inFlightQueryKey = null;
        if (!action.meta.aborted) {
          state.error = action.payload || 'Unable to load calendar tasks.';
        }
      })
      .addCase(createCalendarTask.pending, (state) => {
        state.adding = true;
        state.addError = null;
      })
      .addCase(createCalendarTask.fulfilled, (state, action) => {
        state.adding = false;
        state.addError = null;
        if (state.loaded && taskMatchesQuery(action.payload, state.activeQuery)) {
          const withoutDup = state.tasks.filter((t) => t.task_id !== action.payload.task_id);
          withoutDup.push(action.payload);
          state.tasks = sortCalendarTasks(withoutDup);
        }
      })
      .addCase(createCalendarTask.rejected, (state, action) => {
        state.adding = false;
        state.addError = action.payload || 'Unable to create calendar task.';
      })
      .addCase(removeCalendarTask.pending, (state, action) => {
        state.deletingTaskId = action.meta.arg;
        state.deleteError = null;
      })
      .addCase(removeCalendarTask.fulfilled, (state, action) => {
        state.deletingTaskId = null;
        state.deleteError = null;
        state.tasks = state.tasks.filter((t) => t.task_id !== action.payload);
        state.completedTaskIds = state.completedTaskIds.filter((id) => id !== action.payload);
      })
      .addCase(removeCalendarTask.rejected, (state, action) => {
        state.deletingTaskId = null;
        state.deleteError = action.payload || 'Unable to delete calendar task.';
      })
      .addCase(deleteFarm.fulfilled, (state, action) => {
        const deletedFarmId = action.payload.farmId;
        state.tasks = state.tasks.filter((t) => t.farm_id !== deletedFarmId);
      })
      .addCase(logout, () => initialState);
  },
});

export const { clearCropCalendarErrors, toggleApiTaskCompletion } = cropCalendarSlice.actions;

const selectCropCalendarState = (state: { cropCalendar: CropCalendarState }) => state.cropCalendar;

export const selectCropCalendarUi = createSelector(
  [selectCropCalendarState],
  (cropCalendar) => ({
    tasks: cropCalendar.tasks,
    activeQuery: cropCalendar.activeQuery,
    loading: cropCalendar.loading,
    loaded: cropCalendar.loaded,
    error: cropCalendar.error,
    adding: cropCalendar.adding,
    addError: cropCalendar.addError,
    deletingTaskId: cropCalendar.deletingTaskId,
    deleteError: cropCalendar.deleteError,
    completedTaskIds: cropCalendar.completedTaskIds,
  })
);

export default cropCalendarSlice.reducer;
