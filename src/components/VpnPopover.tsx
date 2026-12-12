import { Check, Globe, Lock, Power, Shield, X } from 'lucide-react';
import type { VpnState } from '../types/browser';
import { formatBytes, VPN_REGION_LIST } from '../utils/browserEngine';

interface VpnPopoverProps {
  vpn: VpnState;
  accentHex: string;
  onClose: () => void;
  onToggleVpn: () => void;
  onSelectRegion: (regionId: string) => void;
  onToggleBypassSearch: () => void;
  onToggleAutoPrivate: () => void;
}

export function VpnPopover({
  vpn,
  accentHex,
  onClose,
  onToggleVpn,
  onSelectRegion,
  onToggleBypassSearch,
  onToggleAutoPrivate,
}: VpnPopoverProps) {
  const currentRegion =
    VPN_REGION_LIST.find((r) => r.id === vpn.regionId) || VPN_REGION_LIST[0];

  return (
    <div
      role="dialog"
      aria-label="Built-in VPN Controls"
      className="absolute left-3 top-[46px] w-[336px] max-w-[calc(100vw-24px)] rounded-xl bg-[var(--gx-bg-surface)] border border-white/[0.12] shadow-2xl z-50 overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-white/[0.07] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Shield
            className="w-4 h-4 shrink-0"
            style={{ color: vpn.enabled ? '#10B981' : '#71717A' }}
          />
          <div>
            <h2 className="text-sm font-semibold text-white leading-tight">Built-in VPN</h2>
            <p className="text-[11.5px] text-zinc-400">
              {vpn.enabled ? 'Encrypted proxy tunnel active' : 'Tunnel disconnected'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close VPN panel"
          className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Main Power Toggle & Connection Stats */}
      <div className="p-4 border-b border-white/[0.07]">
        <button
          type="button"
          onClick={onToggleVpn}
          aria-pressed={vpn.enabled}
          className={`w-full py-2.5 px-4 rounded-lg flex items-center justify-between text-sm font-semibold transition-colors ${
            vpn.enabled
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/40 hover:bg-emerald-500/20'
              : 'bg-white/[0.06] text-zinc-200 border border-white/[0.1] hover:bg-white/[0.1]'
          }`}
        >
          <span className="flex items-center gap-2">
            <Power className="w-4 h-4" />
            <span>{vpn.enabled ? 'VPN Connected' : 'Connect VPN'}</span>
          </span>
          <span className="font-mono text-xs">{vpn.enabled ? 'ON' : 'OFF'}</span>
        </button>

        {/* Connection readout */}
        <div className="mt-3.5 grid grid-cols-2 gap-3 text-xs">
          <div className="bg-[var(--gx-bg-input)] rounded-lg px-3 py-2 border border-white/[0.06]">
            <div className="text-zinc-500 text-[11px]">Virtual Exit IP</div>
            <div className="text-zinc-100 font-mono tabular-nums mt-0.5">
              {vpn.enabled ? currentRegion.exitIp : 'Direct'}
            </div>
          </div>
          <div className="bg-[var(--gx-bg-input)] rounded-lg px-3 py-2 border border-white/[0.06]">
            <div className="text-zinc-500 text-[11px]">Data Routed</div>
            <div className="text-zinc-100 font-mono tabular-nums mt-0.5">
              {formatBytes(vpn.bytesTransferred)}
            </div>
          </div>
        </div>
      </div>

      {/* Virtual Location Selector */}
      <div className="p-3 border-b border-white/[0.07]">
        <div className="px-1 pb-2 flex items-center justify-between text-xs text-zinc-400">
          <span className="font-medium">Virtual Location</span>
          <span className="font-mono text-[11px] text-zinc-500">{currentRegion.countryCode}</span>
        </div>
        <div className="space-y-1 max-h-[244px] overflow-y-auto pr-0.5">
          {VPN_REGION_LIST.map((region) => {
            const isSelected = vpn.regionId === region.id;
            return (
              <button
                key={region.id}
                type="button"
                onClick={() => onSelectRegion(region.id)}
                className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between text-left text-xs transition-colors ${
                  isSelected
                    ? 'bg-white/[0.09] text-white'
                    : 'text-zinc-300 hover:bg-white/[0.04]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Globe className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                  <span className="truncate font-medium">{region.label}</span>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-[11px] text-zinc-500">{region.countryCode}</span>
                  {isSelected && (
                    <Check
                      className="w-3.5 h-3.5"
                      style={{ color: vpn.enabled ? '#10B981' : accentHex }}
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Routing Preferences */}
      <div className="p-3.5 space-y-2.5 text-xs">
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-zinc-300 flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
            Auto-connect in Private Window
          </span>
          <input
            type="checkbox"
            checked={vpn.autoConnectPrivate}
            onChange={onToggleAutoPrivate}
            className="w-4 h-4 rounded accent-emerald-500 cursor-pointer"
          />
        </label>
        <label className="flex items-center justify-between gap-3 cursor-pointer">
          <span className="text-zinc-300">Bypass VPN for default search</span>
          <input
            type="checkbox"
            checked={vpn.bypassSearchEngines}
            onChange={onToggleBypassSearch}
            className="w-4 h-4 rounded accent-emerald-500 cursor-pointer"
          />
        </label>
      </div>
    </div>
  );
}
