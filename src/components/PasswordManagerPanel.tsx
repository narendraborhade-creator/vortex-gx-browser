import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Wand2,
} from 'lucide-react';
import {
  analyzeVaultHealth,
  clearEncryptedVaultStorage,
  decryptVaultEntries,
  doesEntryMatchUrl,
  encryptVaultEntries,
  evaluatePasswordStrength,
  generateStrongPassword,
  loadEncryptedVaultFromStorage,
  normalizeCredentialDomain,
  saveEncryptedVaultToStorage,
  type EncryptedVaultBlob,
  type PasswordEntry,
  type PasswordGeneratorOptions,
} from '../utils/passwordVault';
import { extractHostname, isSafeHttpUrl } from '../utils/browserEngine';

interface PasswordManagerPanelProps {
  activeUrl: string;
  activeTitle: string;
  accentHex: string;
  autofillStatus: string | null;
  onAutofillCredential: (entry: PasswordEntry) => void;
  onOpenUrl: (url: string) => void;
}

const STRENGTH_COLORS: Record<'weak' | 'fair' | 'good' | 'strong', string> = {
  weak: '#EF4444',
  fair: '#F59E0B',
  good: '#06B6D4',
  strong: '#10B981',
};

export function PasswordManagerPanel({
  activeUrl,
  activeTitle,
  accentHex,
  autofillStatus,
  onAutofillCredential,
  onOpenUrl,
}: PasswordManagerPanelProps) {
  const [vaultBlob, setVaultBlob] = useState<EncryptedVaultBlob | null>(() =>
    loadEncryptedVaultFromStorage()
  );
  const [masterKey, setMasterKey] = useState<string | null>(null);
  const [entries, setEntries] = useState<PasswordEntry[]>([]);
  const [busy, setBusy] = useState(false);

  // Setup / unlock form state
  const [passInput, setPassInput] = useState('');
  const [confirmPassInput, setConfirmPassInput] = useState('');
  const [showMasterInput, setShowMasterInput] = useState(false);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Unlocked UI state
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showGenerator, setShowGenerator] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedFeedback, setCopiedFeedback] = useState<string | null>(null);

  // Add / Edit entry fields
  const [siteInput, setSiteInput] = useState('');
  const [domainInput, setDomainInput] = useState('');
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showFormPassword, setShowFormPassword] = useState(false);

  // Password generator state
  const [genOpts, setGenOpts] = useState<PasswordGeneratorOptions>({
    length: 18,
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true,
  });
  const [generatedPreview, setGeneratedPreview] = useState<string>(() =>
    generateStrongPassword({
      length: 18,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: true,
    })
  );

  // Clear master password input error when typing
  useEffect(() => {
    setVaultError(null);
  }, [passInput, confirmPassInput]);

  const isUnlocked = masterKey !== null;

  const health = useMemo(() => analyzeVaultHealth(entries), [entries]);
  const matchingEntries = useMemo(
    () => (isSafeHttpUrl(activeUrl) ? entries.filter((e) => doesEntryMatchUrl(e, activeUrl)) : []),
    [entries, activeUrl]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.siteName.toLowerCase().includes(q) ||
        e.domain.toLowerCase().includes(q) ||
        e.username.toLowerCase().includes(q)
    );
  }, [entries, searchQuery]);

  const formStrength = useMemo(() => evaluatePasswordStrength(passwordInput), [passwordInput]);
  const genStrength = useMemo(() => evaluatePasswordStrength(generatedPreview), [generatedPreview]);

  const persistEntries = async (nextEntries: PasswordEntry[], activeMasterKey: string) => {
    setBusy(true);
    try {
      const nextBlob = await encryptVaultEntries(
        nextEntries,
        activeMasterKey,
        vaultBlob?.saltB64
      );
      saveEncryptedVaultToStorage(nextBlob);
      setVaultBlob(nextBlob);
      setEntries(nextEntries);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passInput.length < 6) {
      setVaultError('Master password must be at least 6 characters.');
      return;
    }
    if (passInput !== confirmPassInput) {
      setVaultError('Master passwords do not match.');
      return;
    }
    setBusy(true);
    setVaultError(null);
    try {
      const blob = await encryptVaultEntries([], passInput);
      saveEncryptedVaultToStorage(blob);
      setVaultBlob(blob);
      setEntries([]);
      setMasterKey(passInput);
      setPassInput('');
      setConfirmPassInput('');
    } catch {
      setVaultError('Unable to initialize encrypted vault in this browser.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlockVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaultBlob || !passInput) return;
    setBusy(true);
    setVaultError(null);
    try {
      const decrypted = await decryptVaultEntries(vaultBlob, passInput);
      setEntries(decrypted);
      setMasterKey(passInput);
      setPassInput('');
      setConfirmReset(false);
    } catch {
      setVaultError('Incorrect master password. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleLockVault = () => {
    setMasterKey(null);
    setEntries([]);
    setRevealedIds({});
    setShowAddForm(false);
    setEditingId(null);
    setPassInput('');
  };

  const handleResetVault = () => {
    clearEncryptedVaultStorage();
    setVaultBlob(null);
    setMasterKey(null);
    setEntries([]);
    setPassInput('');
    setConfirmPassInput('');
    setConfirmReset(false);
    setVaultError(null);
  };

  const openAddForm = () => {
    setEditingId(null);
    if (isSafeHttpUrl(activeUrl)) {
      const host = extractHostname(activeUrl);
      setDomainInput(host);
      setSiteInput(activeTitle && activeTitle !== host ? activeTitle.slice(0, 48) : host);
    } else {
      setDomainInput('');
      setSiteInput('');
    }
    setUsernameInput('');
    setPasswordInput('');
    setShowFormPassword(false);
    setShowAddForm(true);
  };

  const openEditForm = (entry: PasswordEntry) => {
    setEditingId(entry.id);
    setSiteInput(entry.siteName);
    setDomainInput(entry.domain);
    setUsernameInput(entry.username);
    setPasswordInput(entry.password);
    setShowFormPassword(false);
    setShowAddForm(true);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!masterKey) return;
    const normalized = normalizeCredentialDomain(domainInput || siteInput);
    const trimmedUser = usernameInput.trim();
    if (!normalized.domain || !trimmedUser || !passwordInput) return;

    const now = Date.now();
    const label = siteInput.trim() || normalized.domain;

    let nextEntries: PasswordEntry[];
    if (editingId) {
      nextEntries = entries.map((item) =>
        item.id === editingId
          ? {
              ...item,
              siteName: label,
              domain: normalized.domain,
              url: normalized.url,
              username: trimmedUser,
              password: passwordInput,
              updatedAt: now,
            }
          : item
      );
    } else {
      const created: PasswordEntry = {
        id: `pw-${now}-${Math.random().toString(36).slice(2, 6)}`,
        siteName: label,
        domain: normalized.domain,
        url: normalized.url,
        username: trimmedUser,
        password: passwordInput,
        createdAt: now,
        updatedAt: now,
      };
      nextEntries = [created, ...entries];
    }

    await persistEntries(nextEntries, masterKey);
    setShowAddForm(false);
    setEditingId(null);
    setPasswordInput('');
  };

  const handleDeleteEntry = async (id: string) => {
    if (!masterKey) return;
    const next = entries.filter((item) => item.id !== id);
    await persistEntries(next, masterKey);
  };

  const handleCopyText = async (text: string, token: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFeedback(token);
      setTimeout(() => {
        setCopiedFeedback((prev) => (prev === token ? null : prev));
      }, 1600);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  };

  const handleRegenerate = (nextOpts: PasswordGeneratorOptions = genOpts) => {
    setGenOpts(nextOpts);
    setGeneratedPreview(generateStrongPassword(nextOpts));
  };

  // STATE 1: No vault yet -> Create Master Password
  if (!vaultBlob) {
    return (
      <div className="space-y-4">
        <div className="p-3.5 rounded-xl bg-[#0B0C10] border border-white/[0.08] space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: accentHex }} />
            <span>Encrypted Password Vault</span>
          </div>
          <p className="text-[11.5px] text-zinc-400 leading-relaxed">
            Set a master password to protect saved website logins locally with AES-256 encryption. Plaintext passwords are never stored.
          </p>
        </div>

        <form onSubmit={handleCreateVault} className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="vault-create-master" className="text-[11.5px] font-medium text-zinc-300">
              Create Master Password
            </label>
            <div className="relative">
              <input
                id="vault-create-master"
                type={showMasterInput ? 'text' : 'password'}
                value={passInput}
                onChange={(e) => setPassInput(e.target.value)}
                placeholder="At least 6 characters"
                required
                minLength={6}
                className="w-full h-9 pl-3 pr-9 rounded-lg bg-[#0B0C10] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
              />
              <button
                type="button"
                onClick={() => setShowMasterInput((v) => !v)}
                aria-label={showMasterInput ? 'Hide master password' : 'Show master password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200"
              >
                {showMasterInput ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="vault-confirm-master" className="text-[11.5px] font-medium text-zinc-300">
              Confirm Master Password
            </label>
            <input
              id="vault-confirm-master"
              type={showMasterInput ? 'text' : 'password'}
              value={confirmPassInput}
              onChange={(e) => setConfirmPassInput(e.target.value)}
              placeholder="Re-enter master password"
              required
              minLength={6}
              className="w-full h-9 px-3 rounded-lg bg-[#0B0C10] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
            />
          </div>

          {vaultError && (
            <p role="alert" className="text-[11.5px] text-red-300 bg-red-500/10 border border-red-400/25 rounded-lg px-2.5 py-2">
              {vaultError}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-50"
            style={{ backgroundColor: accentHex, color: 'var(--gx-accent-text, #FFFFFF)' }}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{busy ? 'Encrypting Vault...' : 'Create Encrypted Vault'}</span>
          </button>
        </form>
      </div>
    );
  }

  // STATE 2: Vault exists but is locked
  if (!isUnlocked) {
    return (
      <div className="space-y-4">
        <div className="p-3.5 rounded-xl bg-[#0B0C10] border border-white/[0.08] flex items-start gap-2.5">
          <Lock className="w-4 h-4 shrink-0 mt-0.5" style={{ color: accentHex }} />
          <div>
            <div className="text-xs font-semibold text-white">Vault Locked</div>
            <p className="text-[11.5px] text-zinc-400 mt-0.5 leading-relaxed">
              Enter your master password to view, copy, or autofill your saved logins.
            </p>
          </div>
        </div>

        <form onSubmit={handleUnlockVault} className="space-y-3">
          <div className="space-y-1.5">
            <label htmlFor="vault-unlock-master" className="text-[11.5px] font-medium text-zinc-300">
              Master Password
            </label>
            <div className="relative">
              <input
                id="vault-unlock-master"
                type={showMasterInput ? 'text' : 'password'}
                value={passInput}
                onChange={(e) => setPassInput(e.target.value)}
                placeholder="Enter master password"
                required
                className="w-full h-9 pl-3 pr-9 rounded-lg bg-[#0B0C10] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
              />
              <button
                type="button"
                onClick={() => setShowMasterInput((v) => !v)}
                aria-label={showMasterInput ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200"
              >
                {showMasterInput ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {vaultError && (
            <p role="alert" className="text-[11.5px] text-red-300 bg-red-500/10 border border-red-400/25 rounded-lg px-2.5 py-2">
              {vaultError}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full h-9 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-50"
            style={{ backgroundColor: accentHex, color: 'var(--gx-accent-text, #FFFFFF)' }}
          >
            <Unlock className="w-3.5 h-3.5" />
            <span>{busy ? 'Decrypting...' : 'Unlock Vault'}</span>
          </button>
        </form>

        <div className="pt-3 border-t border-white/[0.07]">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="text-[11.5px] text-zinc-500 hover:text-red-300 transition-colors"
            >
              Forgot master password? Reset vault
            </button>
          ) : (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-400/30 space-y-2">
              <p className="text-[11.5px] text-red-200 leading-relaxed">
                Resetting deletes all saved logins in this vault permanently.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetVault}
                  className="px-2.5 py-1 rounded-md bg-red-500/80 hover:bg-red-500 text-[11.5px] font-semibold text-white"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-1 rounded-md text-[11.5px] text-zinc-300 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // STATE 3: Vault Unlocked
  return (
    <div className="space-y-4">
      {/* Top Action Controls */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={openAddForm}
          className="flex-1 h-8 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-opacity hover:opacity-90"
          style={{ backgroundColor: accentHex, color: 'var(--gx-accent-text, #FFFFFF)' }}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Login</span>
        </button>
        <button
          type="button"
          onClick={() => setShowGenerator((v) => !v)}
          aria-pressed={showGenerator}
          title="Strong Password Generator"
          className={`h-8 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors ${
            showGenerator
              ? 'bg-white/[0.12] border-white/25 text-white'
              : 'bg-[#0B0C10] border-white/[0.08] text-zinc-300 hover:text-white hover:bg-white/[0.06]'
          }`}
        >
          <Wand2 className="w-3.5 h-3.5" />
          <span>Gen</span>
        </button>
        <button
          type="button"
          onClick={handleLockVault}
          title="Lock Password Vault"
          aria-label="Lock Vault"
          className="h-8 px-2.5 rounded-lg bg-[#0B0C10] border border-white/[0.08] text-zinc-300 hover:text-white hover:bg-white/[0.06] text-xs font-medium flex items-center gap-1 transition-colors"
        >
          <Lock className="w-3.5 h-3.5" />
          <span>Lock</span>
        </button>
      </div>

      {/* Vault Health Summary */}
      <div className="grid grid-cols-3 gap-1.5 text-center">
        <div className="p-2 rounded-lg bg-[#0B0C10] border border-white/[0.07]">
          <div className="text-sm font-semibold font-mono tabular-nums text-white">{health.total}</div>
          <div className="text-[10.5px] text-zinc-500">Saved</div>
        </div>
        <div className="p-2 rounded-lg bg-[#0B0C10] border border-white/[0.07]">
          <div
            className={`text-sm font-semibold font-mono tabular-nums ${
              health.weakCount > 0 ? 'text-amber-400' : 'text-emerald-400'
            }`}
          >
            {health.weakCount}
          </div>
          <div className="text-[10.5px] text-zinc-500">Weak</div>
        </div>
        <div className="p-2 rounded-lg bg-[#0B0C10] border border-white/[0.07]">
          <div
            className={`text-sm font-semibold font-mono tabular-nums ${
              health.reusedCount > 0 ? 'text-amber-400' : 'text-emerald-400'
            }`}
          >
            {health.reusedCount}
          </div>
          <div className="text-[10.5px] text-zinc-500">Reused</div>
        </div>
      </div>

      {/* Autofill Feedback Banner */}
      {autofillStatus && (
        <div
          role="status"
          className="px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-[11.5px] text-emerald-200 flex items-center gap-2"
        >
          <Check className="w-3.5 h-3.5 shrink-0" />
          <span>{autofillStatus}</span>
        </div>
      )}

      {/* Matching Logins for Current Active Website */}
      {matchingEntries.length > 0 && (
        <div className="p-3 rounded-xl bg-white/[0.04] border border-white/[0.12] space-y-2">
          <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-white">
            <Sparkles className="w-3.5 h-3.5" style={{ color: accentHex }} />
            <span>Matches Current Site</span>
          </div>
          {matchingEntries.map((entry) => (
            <div
              key={`match-${entry.id}`}
              className="p-2 rounded-lg bg-[#0B0C10] border border-white/[0.07] space-y-2"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">{entry.siteName}</div>
                <div className="text-[11px] font-mono text-zinc-400 truncate">{entry.username}</div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onAutofillCredential(entry)}
                  className="flex-1 h-7 px-2 rounded-md text-[11.5px] font-semibold flex items-center justify-center gap-1 transition-opacity hover:opacity-90"
                  style={{ backgroundColor: accentHex, color: 'var(--gx-accent-text, #FFFFFF)' }}
                >
                  <KeyRound className="w-3 h-3" />
                  <span>Autofill</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyText(entry.password, `m-pw-${entry.id}`)}
                  className="h-7 px-2 rounded-md bg-white/[0.07] hover:bg-white/[0.12] text-[11px] text-zinc-200 flex items-center gap-1"
                >
                  {copiedFeedback === `m-pw-${entry.id}` ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>Pass</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Built-In Strong Password Generator */}
      {showGenerator && (
        <div className="p-3 rounded-xl bg-[#0B0C10] border border-white/[0.1] space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white">Password Generator</span>
            <span
              className="text-[10.5px] font-mono font-semibold"
              style={{ color: STRENGTH_COLORS[genStrength.level] }}
            >
              {genStrength.label}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <code className="flex-1 px-2.5 py-2 rounded-lg bg-[#14161F] border border-white/[0.08] text-[11.5px] font-mono text-zinc-100 break-all">
              {generatedPreview}
            </code>
            <button
              type="button"
              onClick={() => handleRegenerate(genOpts)}
              aria-label="Regenerate password"
              className="w-8 h-8 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] flex items-center justify-center text-zinc-200 shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void handleCopyText(generatedPreview, 'gen-copy')}
              aria-label="Copy generated password"
              className="w-8 h-8 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] flex items-center justify-center text-zinc-200 shrink-0"
            >
              {copiedFeedback === 'gen-copy' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-zinc-400">
              <span>Length</span>
              <span className="font-mono text-zinc-200">{genOpts.length} chars</span>
            </div>
            <input
              type="range"
              min={12}
              max={32}
              value={genOpts.length}
              onChange={(e) => handleRegenerate({ ...genOpts, length: Number(e.target.value) })}
              aria-label="Generated password length"
              className="w-full cursor-pointer"
              style={{ accentColor: accentHex }}
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[11px] text-zinc-300">
            {(
              [
                ['uppercase', 'A-Z Upper'],
                ['lowercase', 'a-z Lower'],
                ['numbers', '0-9 Digits'],
                ['symbols', '!@# Symbols'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={genOpts[key]}
                  onChange={(e) => handleRegenerate({ ...genOpts, [key]: e.target.checked })}
                  className="rounded cursor-pointer"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Add / Edit Login Form */}
      {showAddForm && (
        <form
          onSubmit={handleSaveEntry}
          className="p-3 rounded-xl bg-[#0B0C10] border border-white/[0.1] space-y-2.5"
        >
          <div className="text-xs font-semibold text-white">
            {editingId ? 'Edit Saved Login' : 'Save New Login'}
          </div>
          <input
            type="text"
            value={domainInput}
            onChange={(e) => setDomainInput(e.target.value)}
            placeholder="Website (e.g. github.com)"
            aria-label="Website domain"
            required
            className="w-full h-8 px-2.5 rounded-lg bg-[#14161F] border border-white/[0.08] text-xs font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
          />
          <input
            type="text"
            value={siteInput}
            onChange={(e) => setSiteInput(e.target.value)}
            placeholder="Site label (optional)"
            aria-label="Site name"
            className="w-full h-8 px-2.5 rounded-lg bg-[#14161F] border border-white/[0.08] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
          />
          <input
            type="text"
            value={usernameInput}
            onChange={(e) => setUsernameInput(e.target.value)}
            placeholder="Username or email"
            aria-label="Username or email"
            required
            className="w-full h-8 px-2.5 rounded-lg bg-[#14161F] border border-white/[0.08] text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
          />
          <div className="space-y-1.5">
            <div className="flex items-center gap-1">
              <div className="relative flex-1">
                <input
                  type={showFormPassword ? 'text' : 'password'}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Password"
                  aria-label="Login password"
                  required
                  className="w-full h-8 pl-2.5 pr-8 rounded-lg bg-[#14161F] border border-white/[0.08] text-xs font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
                />
                <button
                  type="button"
                  onClick={() => setShowFormPassword((v) => !v)}
                  aria-label={showFormPassword ? 'Hide login password' : 'Show login password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200"
                >
                  {showFormPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  const fresh = generateStrongPassword(genOpts);
                  setPasswordInput(fresh);
                  setShowFormPassword(true);
                }}
                title="Generate strong password"
                aria-label="Generate strong password"
                className="h-8 px-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] text-[11px] font-medium text-zinc-200 flex items-center gap-1 shrink-0"
              >
                <Wand2 className="w-3 h-3" />
                <span>Generate</span>
              </button>
            </div>
            {passwordInput && (
              <div className="flex items-center gap-2">
                <div className="flex-1 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className="h-full transition-all"
                    style={{
                      width: `${formStrength.score}%`,
                      backgroundColor: STRENGTH_COLORS[formStrength.level],
                    }}
                  />
                </div>
                <span
                  className="text-[10.5px] font-mono"
                  style={{ color: STRENGTH_COLORS[formStrength.level] }}
                >
                  {formStrength.label}
                </span>
              </div>
            )}
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setShowAddForm(false);
                setEditingId(null);
              }}
              className="px-2.5 py-1 rounded-md text-xs text-zinc-400 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-3 py-1 rounded-md text-xs font-semibold disabled:opacity-50"
              style={{ backgroundColor: accentHex, color: 'var(--gx-accent-text, #FFFFFF)' }}
            >
              {editingId ? 'Update' : 'Save Login'}
            </button>
          </div>
        </form>
      )}

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search saved logins..."
          aria-label="Search saved logins"
          className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-[#0B0C10] border border-white/[0.08] text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
        />
      </div>

      {/* Saved Credentials List */}
      {filteredEntries.length === 0 ? (
        <div className="py-8 text-center space-y-2">
          <KeyRound className="w-6 h-6 text-zinc-600 mx-auto" />
          <p className="text-xs text-zinc-500">
            {entries.length === 0
              ? 'No logins saved yet. Click Add Login to store your first encrypted credential.'
              : 'No logins match your search.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredEntries.map((entry) => {
            const revealed = Boolean(revealedIds[entry.id]);
            const strength = evaluatePasswordStrength(entry.password);
            const matchesCurrent = doesEntryMatchUrl(entry, activeUrl);

            return (
              <div
                key={entry.id}
                className="p-2.5 rounded-xl bg-[#0B0C10] border border-white/[0.08] space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenUrl(entry.url)}
                    className="flex items-center gap-2 min-w-0 text-left group"
                  >
                    <Globe className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate group-hover:underline">
                        {entry.siteName}
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500 truncate">
                        {entry.domain}
                      </div>
                    </div>
                  </button>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {(strength.level === 'weak' || strength.level === 'fair') && (
                      <span
                        title={`${strength.label} password`}
                        className="p-1 text-amber-400"
                      >
                        <AlertTriangle className="w-3 h-3" />
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditForm(entry)}
                      aria-label={`Edit login for ${entry.siteName}`}
                      className="w-6 h-6 rounded flex items-center justify-center text-zinc-500 hover:text-white hover:bg-white/[0.08]"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteEntry(entry.id)}
                      aria-label={`Delete login for ${entry.siteName}`}
                      className="w-6 h-6 rounded flex items-center justify-center text-zinc-500 hover:text-red-400 hover:bg-red-500/10"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1 text-[11px] font-mono">
                  <div className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#14161F]">
                    <span className="text-zinc-300 truncate">{entry.username}</span>
                    <button
                      type="button"
                      onClick={() => void handleCopyText(entry.username, `u-${entry.id}`)}
                      aria-label={`Copy username for ${entry.siteName}`}
                      className="text-zinc-500 hover:text-white shrink-0"
                    >
                      {copiedFeedback === `u-${entry.id}` ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#14161F]">
                    <span className="text-zinc-300 truncate">
                      {revealed ? entry.password : '••••••••••••'}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedIds((prev) => ({ ...prev, [entry.id]: !prev[entry.id] }))
                        }
                        aria-label={revealed ? 'Hide saved password' : 'Reveal saved password'}
                        className="text-zinc-500 hover:text-white"
                      >
                        {revealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyText(entry.password, `p-${entry.id}`)}
                        aria-label={`Copy password for ${entry.siteName}`}
                        className="text-zinc-500 hover:text-white"
                      >
                        {copiedFeedback === `p-${entry.id}` ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {matchesCurrent && (
                  <button
                    type="button"
                    onClick={() => onAutofillCredential(entry)}
                    className="w-full h-7 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-opacity hover:opacity-90"
                    style={{ backgroundColor: accentHex, color: 'var(--gx-accent-text, #FFFFFF)' }}
                  >
                    <KeyRound className="w-3 h-3" />
                    <span>Autofill on {entry.domain}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
