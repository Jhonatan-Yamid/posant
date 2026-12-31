'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Search, ChevronDown } from 'lucide-react';

export default function SearchableSelect({ value, label = '', onChange, endpoint }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(label);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [dropUp, setDropUp] = useState(false);
  const containerRef = useRef(null);
  const requestRef = useRef(0);

  const fetchOptions = useCallback(async (term) => {
    const requestId = ++requestRef.current;
    setLoading(true);
    try {
      const res = await fetch(`${endpoint}?q=${encodeURIComponent(term)}`);
      const data = res.ok ? await res.json() : { items: [] };
      if (requestId === requestRef.current) {
        setResults(data.items ?? []);
        setActiveIndex(-1);
      }
    } catch {
      if (requestId === requestRef.current) setResults([]);
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = setTimeout(() => { fetchOptions(text.trim()); }, 180);
    return () => clearTimeout(timer);
  }, [open, text, fetchOptions]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (!containerRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
    };
  }, [open]);

  const openList = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    setDropUp(Boolean(rect && rect.bottom + 190 > window.innerHeight));
    setText('');
    setOpen(true);
  };

  const pick = (option) => {
    onChange(option.value, option.label);
    setOpen(false);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      openList();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && open && activeIndex >= 0 && results[activeIndex]) {
      e.preventDefault();
      pick(results[activeIndex]);
    }
  };

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0">
      <div className="flex items-center rounded-xl bg-surface border border-line px-2 gap-1">
        <Search size={14} className="text-muted shrink-0" />
        <input
          type="text"
          value={open ? text : label}
          onFocus={openList}
          onChange={(e) => { setText(e.target.value); setOpen(true); }}
          onKeyDown={onKeyDown}
          placeholder="Buscar ingrediente..."
          aria-label="Buscar ingrediente"
          autoComplete="off"
          className="flex-1 min-w-0 bg-transparent py-2 text-xs outline-none"
        />
        <button
          type="button"
          onClick={() => (open ? setOpen(false) : openList())}
          aria-label="Mostrar ingredientes"
          className="shrink-0 p-1 text-muted hover:text-ink"
        >
          <ChevronDown size={14} />
        </button>
      </div>
      {open && (
        <div
          className={`absolute left-0 right-0 z-30 mt-1 max-h-48 overflow-y-auto rounded-xl bg-surface border border-line shadow-lg ${
            dropUp ? 'bottom-full mb-1' : 'top-full'
          }`}
        >
          {loading && <p className="px-3 py-2 text-xs text-muted">Buscando...</p>}
          {!loading && results.length === 0 && <p className="px-3 py-2 text-xs text-muted">Sin coincidencias</p>}
          {!loading && results.map((o, idx) => (
            <button
              key={o.value}
              type="button"
              onMouseEnter={() => setActiveIndex(idx)}
              onClick={() => pick(o)}
              className={`w-full text-left px-3 py-2 text-xs ${
                o.value === value ? 'bg-accent/30 font-bold' : 'hover:bg-surface2'
              } ${idx === activeIndex ? 'bg-surface2' : ''}`}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
