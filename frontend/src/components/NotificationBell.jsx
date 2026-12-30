import { useEffect, useState, useSyncExternalStore } from 'react';
import { FaBell } from 'react-icons/fa';
import { io } from 'socket.io-client';
import api, { API_BASE } from '../api/axios';
import { createInbox } from './notifications.mjs';

const origin = new URL(API_BASE, window.location.origin).origin;

export default function NotificationBell({ userId }) {
  const [store] = useState(createInbox);
  const { items, count, hasMore, error } = useSyncExternalStore(store.subscribe, store.getState);
  const [open, setOpen] = useState(false);
  const [actions, setActions] = useState(null);

  useEffect(() => {
    const socket = io(origin, { transports: ['websocket'], withCredentials: true, autoConnect: false });
    let revision = 0;
    let pages = 1;
    let disposed = false;

    // Refresh every displayed page so reconnects also reconcile reads from other tabs.
    async function refresh() {
      const request = ++revision;
      try {
        const items = [];
        let hasMore = true;
        for (let page = 0; page < pages && hasMore; page++) {
          const before = items.at(-1)?._id;
          const { data } = await api.get('/notifications', { params: { before } });
          if (request !== revision) return;
          items.push(...data.items);
          hasMore = data.hasMore;
        }
        const { data } = await api.get('/notifications/unread-count');
        if (request === revision) store.dispatch(store.loaded({ items, hasMore, count: data.count }));
      } catch {
        if (request === revision) store.dispatch(store.failed());
      }
    }

    async function read(id) {
      try {
        await api.patch(id ? `/notifications/${id}/read` : '/notifications/read-all');
        if (!disposed) refresh();
      } catch {
        store.dispatch(store.failed());
      }
    }

    setActions({ refresh, read, more() { pages++; refresh(); } });
    socket.on('connect', refresh);
    socket.on('notifications-read', refresh);
    socket.on('notification', item => {
      if (item.recipientId !== userId) return;
      store.dispatch(store.received(item));
      refresh();
    });
    socket.connect();
    refresh();
    return () => {
      disposed = true;
      revision++;
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [store, userId]);

  return (
    <div className="relative text-navy" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} onKeyDown={event => {
      if (event.key === 'Escape') setOpen(false);
    }}>
      <button aria-label={`Notifications, ${count} unread`} aria-expanded={open}
        className="relative p-2 text-xl hover:text-terracotta" onClick={() => {
          if (!open) actions?.refresh();
          setOpen(!open);
        }}>
        <FaBell />
        {count > 0 && <span className="absolute -top-1 -right-1 rounded-full bg-terracotta text-white text-xs px-1.5">{count}</span>}
      </button>
      {open && <section className="absolute right-0 mt-3 w-80 max-w-[85vw] bg-white shadow-xl rounded-xl border border-gray-100 max-h-[70vh] overflow-auto text-sm">
        <div className="flex justify-between p-4">
          <strong>Notifications</strong>
          {count > 0 && <button className="text-terracotta" onClick={() => actions.read()}>Mark all as read</button>}
        </div>
        {error && <button className="p-4" onClick={actions.refresh}>Couldn’t sync. Retry</button>}
        {!items.length && !error && <p className="p-4">No notifications yet</p>}
        {items.map(item => <button key={item._id} aria-disabled={item.isRead}
          onClick={() => !item.isRead && actions.read(item._id)}
          className={`block w-full text-left p-4 border-t border-gray-100 ${item.isRead ? 'text-gray-500' : 'bg-orange-50 hover:bg-orange-100'}`}>
          <strong>{item.title}</strong>
          <p>{item.message}</p>
          <time className="text-xs">{new Date(item.createdAt).toLocaleString()}</time>
        </button>)}
        {hasMore && <button className="p-4 text-terracotta" onClick={actions.more}>Load older notifications</button>}
      </section>}
    </div>
  );
}
