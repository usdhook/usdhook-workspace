import React, { useEffect, useRef, useState } from 'react';
import { IconCheck, IconChevronDown, IconGlobe } from '../icons';
import { CHECKOUT_LOCALES } from './i18n';
import type { CheckoutLang } from './types';

export function LanguageSelect({
  lang,
  onChange,
  ariaLabel,
}: {
  lang: CheckoutLang;
  onChange: (next: CheckoutLang) => void;
  ariaLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const current = CHECKOUT_LOCALES.find((l) => l.code === lang) || CHECKOUT_LOCALES[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="lang-select" ref={rootRef}>
      <button
        type="button"
        className="btn btn-ghost btn-sm lang-select-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <IconGlobe size={13} />
        <span>{current.shortLabel}</span>
        <IconChevronDown size={12} className={open ? 'lang-chev-open' : 'lang-chev'} />
      </button>
      {open && (
        <div className="lang-select-menu" role="listbox" aria-label={ariaLabel}>
          {CHECKOUT_LOCALES.map((item) => {
            const active = item.code === lang;
            return (
              <button
                key={item.code}
                type="button"
                role="option"
                aria-selected={active}
                className={`lang-select-option${active ? ' active' : ''}`}
                onClick={() => {
                  onChange(item.code);
                  setOpen(false);
                }}
              >
                <span className="lang-option-native">{item.nativeLabel}</span>
                {active && <IconCheck size={13} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
