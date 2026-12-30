export function received(state, { payload }) {
  if (state.items.some(item => item._id === payload._id)) return;
  state.items.unshift(payload);
  if (!payload.isRead) state.count++;
}

export function loaded(state, { payload }) {
  Object.assign(state, payload, { error: false });
}
