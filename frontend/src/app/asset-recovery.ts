export interface AssetRecovery {
  recover: (url?: string, manual?: boolean) => Promise<boolean>;
  boot: () => Promise<boolean>;
  canReload: () => boolean;
  destination: () => string;
  ready: () => void;
  render: (element: HTMLElement, loading?: boolean) => void;
}

declare global {
  interface Window { __rkAssets?: AssetRecovery }
}
