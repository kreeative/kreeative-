'use client';

import { useEffect } from 'react';

/** The store's name in the title, and the practical information once the booking script knows the store. */
export function BookingName() {
  useEffect(() => {
    const onReady = (e: Event) => {
      const c = (e as CustomEvent<{ config?: { store?: { name?: string } } }>).detail?.config;
      if (!c || !c.store || !c.store.name) return;
      const name = document.getElementById('name');
      if (name) name.textContent = c.store.name;
      document.title = 'Prendre rendez-vous · ' + c.store.name;
      const info = document.getElementById('info');
      if (info) info.hidden = false;
    };
    document.addEventListener('jeere:booking-ready', onReady);
    return () => document.removeEventListener('jeere:booking-ready', onReady);
  }, []);
  return null;
}
