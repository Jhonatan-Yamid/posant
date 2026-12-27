'use client';

import { useEffect } from 'react';

export default function ThemeApplier({ themeMode = 'LIGHT', primaryColor = '#FEDB71' }) {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = themeMode;
    if (/^#[0-9a-fA-F]{6}$/.test(primaryColor)) {
      root.style.setProperty('--tenant-primary', primaryColor);
    }
  }, [themeMode, primaryColor]);
  return null;
}
