import { configureStore, createSlice } from '@reduxjs/toolkit';
import { received, loaded } from './notificationReducers.mjs';

export function createInbox() {
  const slice = createSlice({
    name: 'notifications',
    initialState: { items: [], count: 0, hasMore: false, error: false },
    reducers: {
      received,
      loaded,
      failed(state) {
        state.error = true;
      }
    }
  });
  const store = configureStore({ reducer: slice.reducer });
  return { ...store, ...slice.actions };
}
