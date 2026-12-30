import React from 'react';

interface CryptoIconProps {
  size?: number;
  className?: string;
}

const CHAIN_DISPLAY_NAMES: Record<string, string> = {
  tron: 'Tron',
  trx: 'Tron',
  solana: 'Solana',
  sol: 'Solana',
  bsc: 'BNB Smart Chain',
  bnb: 'BNB Smart Chain',
  base: 'Base',
  polygon: 'Polygon PoS',
  matic: 'Polygon PoS',
  pol: 'Polygon PoS',
  arbitrum: 'Arbitrum One',
  arb: 'Arbitrum One',
  ethereum: 'Ethereum',
  eth: 'Ethereum',
  optimism: 'Optimism',
  op: 'Optimism',
  avalanche: 'Avalanche',
  avax: 'Avalanche',
};

export function formatChainName(chain?: string, fallbackName?: string): string {
  if (fallbackName) return fallbackName;
  const key = String(chain || '').trim().toLowerCase();
  if (!key) return '—';
  return CHAIN_DISPLAY_NAMES[key] || key.charAt(0).toUpperCase() + key.slice(1);
}

function normalizeChainKey(chain?: string): string {
  const raw = String(chain || '').trim().toLowerCase();
  if (raw === 'trx') return 'tron';
  if (raw === 'sol') return 'solana';
  if (raw === 'bnb' || raw === 'bnb-smart-chain') return 'bsc';
  if (raw === 'matic' || raw === 'pol') return 'polygon';
  if (raw === 'arb' || raw === 'arbitrum-one') return 'arbitrum';
  if (raw === 'eth') return 'ethereum';
  if (raw === 'op') return 'optimism';
  if (raw === 'avax') return 'avalanche';
  return raw;
}

export function ChainIcon({
  chain,
  size = 18,
  className,
}: CryptoIconProps & { chain?: string }) {
  const uid = React.useId().replace(/:/g, '');
  const key = normalizeChainKey(chain);
  const cls = className ? `crypto-icon ${className}` : 'crypto-icon';

  switch (key) {
    case 'tron':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <circle cx="12" cy="12" r="11" fill="#EB0029" />
          <path
            d="M6.4 7.0L15.0 8.5L17.8 10.9L11.6 18.2L6.4 7.0Z"
            stroke="#FFFFFF"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          <path
            d="M6.4 7.0L12.7 11.2L15.0 8.5M12.7 11.2L17.8 10.9M12.7 11.2L11.6 18.2"
            stroke="#FFFFFF"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'solana': {
      const gradId = `sol-grad-${uid}`;
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="6" y1="17" x2="18" y2="7" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#9945FF" />
              <stop offset="52%" stopColor="#4E95F5" />
              <stop offset="100%" stopColor="#14F195" />
            </linearGradient>
          </defs>
          <circle cx="12" cy="12" r="10.6" fill="#111114" stroke="#3F3F46" strokeWidth="0.8" />
          <path d="M7.3 9.1L8.8 7.5H17.1L15.6 9.1H7.3Z" fill={`url(#${gradId})`} />
          <path d="M16.7 12.8L15.2 11.2H6.9L8.4 12.8H16.7Z" fill={`url(#${gradId})`} />
          <path d="M7.3 16.5L8.8 14.9H17.1L15.6 16.5H7.3Z" fill={`url(#${gradId})`} />
        </svg>
      );
    }
    case 'bsc':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <circle cx="12" cy="12" r="11" fill="#F0B90B" />
          <path d="M12 10.1L13.9 12L12 13.9L10.1 12L12 10.1Z" fill="#FFFFFF" />
          <path d="M8.5 10.2L12 6.7L15.5 10.2L14.0 11.7L12 9.7L10.0 11.7L8.5 10.2Z" fill="#FFFFFF" />
          <path d="M8.5 13.8L12 17.3L15.5 13.8L14.0 12.3L12 14.3L10.0 12.3L8.5 13.8Z" fill="#FFFFFF" />
          <path d="M6.2 12L7.7 10.5L9.2 12L7.7 13.5L6.2 12Z" fill="#FFFFFF" />
          <path d="M14.8 12L16.3 10.5L17.8 12L16.3 13.5L14.8 12Z" fill="#FFFFFF" />
        </svg>
      );
    case 'base':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <circle cx="12" cy="12" r="11" fill="#0052FF" />
          <path
            d="M12 5.5a6.5 6.5 0 1 1-6.41 7.6h7.21v-2.2H5.59A6.5 6.5 0 0 1 12 5.5Z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'polygon':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <circle cx="12" cy="12" r="11" fill="#8247E5" />
          <path
            d="M11.6 9.8V9.0L9.0 7.5L6.3 9.0V12.1L9.0 13.6L15.0 10.4L17.7 11.9V15.0L15.0 16.5L12.4 15.0V14.2"
            stroke="#FFFFFF"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'arbitrum':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <circle cx="12" cy="12" r="11" fill="#213147" />
          <polygon
            points="12,4.8 18.2,8.4 18.2,15.6 12,19.2 5.8,15.6 5.8,8.4"
            stroke="#96BEDC"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path d="M8.1 15.4L11.1 8.6H12.8L9.8 15.4H8.1Z" fill="#FFFFFF" />
          <path d="M12.2 12.1L13.7 15.4H15.5L13.3 10.3L12.2 12.1Z" fill="#28A0F0" />
          <path d="M14.2 9.7L16.2 14.3L17.2 13.5L15.1 8.8L14.2 9.7Z" fill="#28A0F0" />
        </svg>
      );
    case 'ethereum':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <circle cx="12" cy="12" r="11" fill="#627EEA" />
          <path d="M12 5.2L7.8 12.1L12 14.5V5.2Z" fill="#FFFFFF" />
          <path d="M12 5.2L16.2 12.1L12 14.5V5.2Z" fill="#FFFFFF" fillOpacity="0.72" />
          <path d="M12 15.6L7.8 13.1L12 18.8V15.6Z" fill="#FFFFFF" />
          <path d="M12 15.6L16.2 13.1L12 18.8V15.6Z" fill="#FFFFFF" fillOpacity="0.72" />
        </svg>
      );
    case 'optimism':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <circle cx="12" cy="12" r="11" fill="#FF0420" />
          <text
            x="12"
            y="15.3"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="9.5"
            fontWeight="800"
            fontFamily="Inter, system-ui, sans-serif"
          >
            OP
          </text>
        </svg>
      );
    case 'avalanche':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <circle cx="12" cy="12" r="11" fill="#E84142" />
          <path d="M11.6 7.0L6.6 15.8H9.5L13.1 9.5L11.6 7.0Z" fill="#FFFFFF" />
          <path d="M14.3 11.7L12.0 15.8H17.4L14.3 11.7Z" fill="#FFFFFF" />
        </svg>
      );
    default: {
      const mono = (key.slice(0, 2) || '?').toUpperCase();
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <circle cx="12" cy="12" r="11" fill="#6366F1" />
          <text
            x="12"
            y="15.2"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="8.8"
            fontWeight="700"
            fontFamily="Inter, system-ui, sans-serif"
          >
            {mono}
          </text>
        </svg>
      );
    }
  }
}

export function AssetIcon({
  asset,
  size = 16,
  className,
}: CryptoIconProps & { asset?: string }) {
  const sym = String(asset || '').trim().toUpperCase();
  const cls = className ? `crypto-icon ${className}` : 'crypto-icon';

  if (sym === 'USDT' || sym === 'USDT0') {
    const isUsdt0 = sym === 'USDT0';
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="#26A17B" />
        <path d="M7.3 7.0H16.7V9.2H13.2V17.4H10.8V9.2H7.3V7.0Z" fill="#FFFFFF" />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M12 10.2C15.2 10.2 17.8 10.95 17.8 11.9C17.8 12.85 15.2 13.6 12 13.6C8.8 13.6 6.2 12.85 6.2 11.9C6.2 10.95 8.8 10.2 12 10.2ZM12 12.7C14.4 12.7 16.3 12.28 16.3 11.75C16.3 11.22 14.4 10.8 12 10.8C9.6 10.8 7.7 11.22 7.7 11.75C7.7 12.28 9.6 12.7 12 12.7Z"
          fill="#FFFFFF"
        />
        {isUsdt0 && (
          <>
            <circle cx="18.2" cy="18.2" r="4.8" fill="#0F766E" stroke="#FFFFFF" strokeWidth="1.2" />
            <text
              x="18.2"
              y="20.6"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="6.8"
              fontWeight="800"
              fontFamily="Inter, system-ui, sans-serif"
            >
              0
            </text>
          </>
        )}
      </svg>
    );
  }

  if (sym === 'USDC') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="#2775CA" />
        <path
          d="M9.4 6.6A6.2 6.2 0 0 0 9.4 17.4"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M14.6 6.6A6.2 6.2 0 0 1 14.6 17.4"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path d="M12 7.2V16.8" stroke="#FFFFFF" strokeWidth="1.45" strokeLinecap="round" />
        <path
          d="M14.0 9.7C14.0 8.65 13.1 8.15 12 8.15C10.85 8.15 10.05 8.7 10.05 9.6C10.05 10.6 10.95 11.0 12.1 11.35C13.3 11.7 14.15 12.15 14.15 13.25C14.15 14.3 13.25 14.95 12 14.95C10.8 14.95 9.95 14.4 9.85 13.35"
          stroke="#FFFFFF"
          strokeWidth="1.45"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (sym === 'DAI') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
        <circle cx="12" cy="12" r="11" fill="#F5AC37" />
        <path
          d="M8.5 7.4H12.2C14.9 7.4 16.8 9.3 16.8 12C16.8 14.7 14.9 16.6 12.2 16.6H8.5V7.4Z"
          stroke="#FFFFFF"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M6.8 10.7H17.8M6.8 13.3H17.8" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }

  const mono = (sym.slice(0, 2) || '$').toUpperCase();
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="#4F46E5" />
      <text
        x="12"
        y="15.2"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="8.8"
        fontWeight="700"
        fontFamily="Inter, system-ui, sans-serif"
      >
        {mono}
      </text>
    </svg>
  );
}

export function ChainLabel({
  chain,
  label,
  size = 18,
  className,
}: {
  chain?: string;
  label?: string;
  size?: number;
  className?: string;
}) {
  return (
    <span className={className ? `crypto-inline ${className}` : 'crypto-inline'}>
      <ChainIcon chain={chain} size={size} />
      <span>{label || formatChainName(chain)}</span>
    </span>
  );
}

export function AssetLabel({
  asset,
  size = 16,
  className,
}: {
  asset?: string;
  size?: number;
  className?: string;
}) {
  return (
    <span className={className ? `crypto-inline ${className}` : 'crypto-inline'}>
      <AssetIcon asset={asset} size={size} />
      <span className="mono">{asset || '—'}</span>
    </span>
  );
}

export function ChainAssetBadge({
  chain,
  chainLabel,
  asset,
  size = 16,
  className,
}: {
  chain?: string;
  chainLabel?: string;
  asset?: string;
  size?: number;
  className?: string;
}) {
  if (!chain) return <span className="text-muted">—</span>;
  return (
    <span className={className ? `crypto-pair ${className}` : 'crypto-pair'}>
      <span className="crypto-inline">
        <ChainIcon chain={chain} size={size} />
        <span>{chainLabel || formatChainName(chain)}</span>
      </span>
      {asset && (
        <>
          <span className="crypto-pair-sep">/</span>
          <span className="crypto-inline">
            <AssetIcon asset={asset} size={size} />
            <span className="mono">{asset}</span>
          </span>
        </>
      )}
    </span>
  );
}
