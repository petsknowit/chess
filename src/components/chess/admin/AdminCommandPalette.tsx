import React, { useEffect, useState } from 'react';
import { Command, Search, X } from 'lucide-react';

export interface PaletteItem {
  id: string;
  label: string;
  desc: string;
  group: string;
}

interface AdminCommandPaletteProps {
  open: boolean;
  items: PaletteItem[];
  onClose: () => void;
  onSelect: (id: string) => void;
}

export const AdminCommandPalette: React.FC<AdminCommandPaletteProps> = ({ open, items, onClose, onSelect }) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filtered = q
    ? items.filter(
        (i) =>
          i.label.toLowerCase().includes(q) ||
          i.desc.toLowerCase().includes(q) ||
          i.group.toLowerCase().includes(q)
      )
    : items;

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/60 p-4 pt-20" onClick={onClose}>
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#2C3E57] dark:bg-[#182235]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-slate-200 px-4 py-3 dark:border-slate-700/60">
          <Search className="h-4 w-4 text-[#E5B85C]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to any permitted admin tool, control room, or action..."
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-[#F8FAFC]"
          />
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-slate-500 dark:text-[#AAB7C9]">No matching admin commands.</p>
          ) : (
            filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item.id);
                  onClose();
                }}
                className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-slate-100 dark:hover:bg-[#202D42]"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-[#F8FAFC]">{item.label}</p>
                  <p className="truncate text-[11px] text-slate-500 dark:text-[#AAB7C9]">{item.desc}</p>
                </div>
                <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-[#101827] dark:text-[#AAB7C9]">
                  {item.group}
                </span>
              </button>
            ))
          )}
        </div>
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-700/60 dark:text-[#AAB7C9]">
          <span className="inline-flex items-center gap-1"><Command className="h-3 w-3" /> Cmd/Ctrl + K anytime</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
};
