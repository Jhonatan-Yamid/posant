'use client';

import { useEffect } from 'react';
import { accentInkFor } from '@/lib/theme';

export default function ThemeApplier({ themeMode = 'LIGHT', primaryColor = '#FEDB71' }) {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = themeMode;
    if (/^#[0-9a-fA-F]{6}$/.test(primaryColor)) {
      root.style.setProperty('--tenant-primary', primaryColor);
      root.style.setProperty('--accent-ink', accentInkFor(primaryColor));
    }
  }, [themeMode, primaryColor]);
  return null;
}
