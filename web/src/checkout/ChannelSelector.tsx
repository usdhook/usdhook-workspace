import React, { useEffect, useRef, useState } from 'react';
import { AssetIcon, ChainIcon, formatChainName } from '../components/cryptoIcons';
import { IconCheck, IconChevronDown } from '../icons';
import type { CheckoutChannel } from './types';

interface ChannelSelectorProps {
  channels: CheckoutChannel[];
  activeChain?: string;
  activeAsset?: string;
  lastUsedChannel: string | null;
  lastUsedLabel: string;
  disabled: boolean;
  onSelect: (chain: string, asset: string) => void;
}

const COMPACT_PILL_LIMIT = 4;

export function ChannelSelector({
  channels,
  activeChain,
  activeAsset,
  lastUsedChannel,
  lastUsedLabel,
  disabled,
  onSelect,
}: ChannelSelectorProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (channels.length <= COMPACT_PILL_LIMIT) {
    return (
      <div className="channel-pills">
        {channels.map((ch) => {
          const active = activeChain === ch.chain && activeAsset === ch.asset;
          const isLastUsed = lastUsedChannel === `${ch.chain}:${ch.asset}` && channels.length > 1;
          return (
            <button
              key={`${ch.chain}-${ch.asset}`}
              type="button"
              className={`channel-pill ${active ? 'active' : ''}`}
              disabled={disabled}
              aria-label={ch.label}
              onClick={() => onSelect(ch.chain, ch.asset)}
            >
              <ChainIcon chain={ch.chain} size={17} />
              <span>{ch.chain_name || formatChainName(ch.chain)}</span>
              <span className="channel-pill-asset mono">
                <AssetIcon asset={ch.asset} size={14} />
                <span>{ch.asset}</span>
              </span>
              {isLastUsed && !active && (
                <span className="channel-last-used">· {lastUsedLabel}</span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  const current =
    channels.find((ch) => ch.chain === activeChain && ch.asset === activeAsset) || channels[0];

  return (
    <div className="channel-dropdown" ref={rootRef}>
      <button
        type="button"
        className={`channel-trigger ${open ? 'open' : ''}`}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="channel-trigger-main">
          <ChainIcon chain={current.chain} size={20} />
          <span className="channel-trigger-chain">
            {current.chain_name || formatChainName(current.chain)}
          </span>
          <span className="channel-trigger-asset mono">
            <AssetIcon asset={current.asset} size={16} />
            <span>{current.asset}</span>
          </span>
        </span>
        <span className="channel-trigger-right">
          <span className="channel-trigger-count">{channels.length}</span>
          <IconChevronDown size={15} className={open ? 'channel-chevron open' : 'channel-chevron'} />
        </span>
      </button>

      {open && (
        <div className="channel-menu" role="listbox">
          {channels.map((ch) => {
            const active = activeChain === ch.chain && activeAsset === ch.asset;
            const isLastUsed = lastUsedChannel === `${ch.chain}:${ch.asset}`;
            return (
              <button
                key={`${ch.chain}-${ch.asset}`}
                type="button"
                role="option"
                aria-selected={active}
                className={`channel-option ${active ? 'active' : ''}`}
                disabled={disabled}
                onClick={() => {
                  setOpen(false);
                  if (!active) onSelect(ch.chain, ch.asset);
                }}
              >
                <span className="channel-option-left">
                  <ChainIcon chain={ch.chain} size={18} />
                  <span className="channel-option-chain">
                    {ch.chain_name || formatChainName(ch.chain)}
                  </span>
                  {isLastUsed && !active && (
                    <span className="channel-last-used">· {lastUsedLabel}</span>
                  )}
                </span>
                <span className="channel-option-right">
                  <span className="channel-option-asset mono">
                    <AssetIcon asset={ch.asset} size={15} />
                    <span>{ch.asset}</span>
                  </span>
                  {active && <IconCheck size={14} className="channel-option-check" />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
