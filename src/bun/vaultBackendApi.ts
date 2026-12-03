import {
	calculatePasswordEntropy,
	deriveMasterKey,
	generatePassword,
	generateSaltHex,
} from "./crypto/vaultCrypto";
import {
	clearVaultBackup,
	filterVaultItems,
	getVaultMetadata,
	loadEncryptedVault,
	purgeExpiredTrash,
	saveEncryptedVault,
	saveVaultMetadata,
} from "./db/vaultStorage";
import { getVaultSettings } from "./db/settingsStorage";
import { getInitialSeedItems } from "./db/seedVault";
import { copySecretToClipboard } from "./services/clipboardService";
import { generateTotpStatus, parseOtpauthUrl } from "./totp/totpEngine";
import type { VaultItem, VaultItemType, VaultMetadata } from "./types";
import { scanQrCodeFromBlob } from "./ocr/qrScanner";

const LOCKOUT_STORAGE_KEY = "safevault_unlock_lockout";

interface LockoutState {
	attempts: number;
	lockedUntil: number;
}

function readLockoutState(): LockoutState {
	if (typeof localStorage === "undefined") return { attempts: 0, lockedUntil: 0 };
	try {
		const raw = localStorage.getItem(LOCKOUT_STORAGE_KEY);
		if (!raw) return { attempts: 0, lockedUntil: 0 };
		const parsed = JSON.parse(raw);
		return {
			attempts: typeof parsed.attempts === "number" && parsed.attempts >= 0 ? parsed.attempts : 0,
			lockedUntil: typeof parsed.lockedUntil === "number" && parsed.lockedUntil >= 0 ? parsed.lockedUntil : 0,
		};
	} catch {
		return { attempts: 0, lockedUntil: 0 };
	}
}

function writeLockoutState(state: LockoutState): void {
	if (typeof localStorage !== "undefined") {
		if (state.attempts === 0 && state.lockedUntil === 0) {
			localStorage.removeItem(LOCKOUT_STORAGE_KEY);
		} else {
			localStorage.setItem(LOCKOUT_STORAGE_KEY, JSON.stringify(state));
		}
	}
}

export class VaultBackendAPI {
	private activeMasterKey: CryptoKey | null = null;
	private cachedItems: VaultItem[] = [];
	private isUnlocked = false;
	private memoryLockout: LockoutState = { attempts: 0, lockedUntil: 0 };
	private bridgeAuthToken = "";

	public setBridgeAuthToken(token: string): void {
		this.bridgeAuthToken = token;
	}

	public getBridgeAuthToken(): string {
		return this.bridgeAuthToken;
	}

	private getLockoutState(): LockoutState {
		const stored = readLockoutState();
		return {
			attempts: Math.max(this.memoryLockout.attempts, stored.attempts),
			lockedUntil: Math.max(this.memoryLockout.lockedUntil, stored.lockedUntil),
		};
	}

	private setLockoutState(state: LockoutState): void {
		this.memoryLockout = state;
		writeLockoutState(state);
	}

	public getLockoutRemainingSeconds(): number {
		const { lockedUntil } = this.getLockoutState();
		const remainingMs = lockedUntil - Date.now();
		return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
	}

	public isConfigured(): boolean {
		return getVaultMetadata() !== null;
	}

	public getUnlockStatus(): boolean {
		return this.isUnlocked;
	}

	public lockVault(): void {
		this.activeMasterKey = null;
		this.cachedItems = [];
		this.isUnlocked = false;
	}

	public async setupVault(masterPassword: string): Promise<boolean> {
		if (!masterPassword || masterPassword.length < 10) {
			throw new Error("Master password must be at least 10 characters long.");
		}

		const settings = getVaultSettings();
		const saltHex = generateSaltHex();
		const metadata: VaultMetadata = {
			vaultId: `vault-${Date.now()}`,
			version: 1,
			saltHex,
			params: {
				algorithm: "AES-256-GCM",
				kdf: "Argon2id",
				iterations: settings.argon2Iterations,
				memorySize: settings.argon2Memory,
				parallelism: settings.argon2Parallelism,
			},
		};

		const key = await deriveMasterKey(masterPassword, saltHex, metadata.params);
		const initialItems = getInitialSeedItems();

		saveVaultMetadata(metadata);
		await saveEncryptedVault(initialItems, key);
		this.setLockoutState({ attempts: 0, lockedUntil: 0 });

		this.activeMasterKey = key;
		this.cachedItems = initialItems;
		this.isUnlocked = true;
		return true;
	}

	public async unlockVault(masterPassword: string): Promise<boolean> {
		const metadata = getVaultMetadata();
		if (!metadata) {
			return await this.setupVault(masterPassword);
		}

		const remaining = this.getLockoutRemainingSeconds();
		if (remaining > 0) {
			throw new Error(`Too many failed attempts. Try again in ${remaining} seconds.`);
		}

		const key = await deriveMasterKey(masterPassword, metadata.saltHex, metadata.params);
		try {
			const loaded = await loadEncryptedVault(key);
			const { items, purged } = purgeExpiredTrash(loaded);
			if (purged > 0) {
				await saveEncryptedVault(items, key);
			}
			this.setLockoutState({ attempts: 0, lockedUntil: 0 });
			this.activeMasterKey = key;
			this.cachedItems = items;
			this.isUnlocked = true;
			return true;
		} catch (e) {
			this.isUnlocked = false;
			const prev = this.getLockoutState();
			const nextAttempts = prev.attempts + 1;
			let lockedUntil = 0;
			if (nextAttempts >= 3) {
				const penaltySeconds = Math.min(Math.pow(2, nextAttempts - 3) * 10, 3600);
				lockedUntil = Date.now() + penaltySeconds * 1000;
			}
			this.setLockoutState({ attempts: nextAttempts, lockedUntil });
			if (lockedUntil > 0) {
				const secs = Math.ceil((lockedUntil - Date.now()) / 1000);
				throw new Error(`Too many failed attempts. Try again in ${secs} seconds.`);
			}
			throw new Error("Incorrect master password");
		}
	}

	public async resetToInitialSeed(): Promise<VaultItem[]> {
		if (!this.isUnlocked || !this.activeMasterKey) throw new Error("Vault is locked.");
		const newSeedItems = getInitialSeedItems();
		this.cachedItems = newSeedItems;
		await saveEncryptedVault(newSeedItems, this.activeMasterKey);
		return newSeedItems;
	}

	public getItems(query = "", filterType: "all" | VaultItemType | "favorites" | "trash" = "all"): VaultItem[] {
		if (!this.isUnlocked) throw new Error("Vault is locked.");
		return filterVaultItems(this.cachedItems, query, filterType);
	}

	public async saveItem(item: VaultItem): Promise<VaultItem> {
		if (!this.isUnlocked || !this.activeMasterKey) throw new Error("Vault is locked.");

		const existingIndex = this.cachedItems.findIndex((i) => i.id === item.id);
		const now = Date.now();
		let updatedItem: VaultItem = {
			...item,
			updatedAt: now,
		};

		if (existingIndex >= 0) {
			const prev = this.cachedItems[existingIndex];
			if (
				prev.type === "password" &&
				updatedItem.type === "password" &&
				prev.password &&
				prev.password !== updatedItem.password
			) {
				const priorHistory = Array.isArray(prev.passwordHistory) ? prev.passwordHistory : [];
				updatedItem = {
					...updatedItem,
					passwordHistory: [{ password: prev.password, changedAt: now }, ...priorHistory].slice(0, 20),
				};
			} else if (prev.type === "password" && updatedItem.type === "password" && !updatedItem.passwordHistory && prev.passwordHistory) {
				updatedItem = { ...updatedItem, passwordHistory: prev.passwordHistory };
			}
			this.cachedItems[existingIndex] = updatedItem;
		} else {
			this.cachedItems.unshift(updatedItem);
		}

		await saveEncryptedVault(this.cachedItems, this.activeMasterKey);
		return updatedItem;
	}

	public async softDeleteItem(id: string): Promise<VaultItem | null> {
		if (!this.isUnlocked || !this.activeMasterKey) throw new Error("Vault is locked.");
		const idx = this.cachedItems.findIndex((i) => i.id === id);
		if (idx < 0) return null;
		const updated = { ...this.cachedItems[idx], deletedAt: Date.now(), updatedAt: Date.now() };
		this.cachedItems[idx] = updated;
		await saveEncryptedVault(this.cachedItems, this.activeMasterKey);
		return updated;
	}

	public async restoreItem(id: string): Promise<VaultItem | null> {
		if (!this.isUnlocked || !this.activeMasterKey) throw new Error("Vault is locked.");
		const idx = this.cachedItems.findIndex((i) => i.id === id);
		if (idx < 0) return null;
		const { deletedAt: _removed, ...rest } = this.cachedItems[idx];
		const restored = { ...rest, updatedAt: Date.now() } as VaultItem;
		this.cachedItems[idx] = restored;
		await saveEncryptedVault(this.cachedItems, this.activeMasterKey);
		return restored;
	}

	public async deleteItem(id: string): Promise<boolean> {
		if (!this.isUnlocked || !this.activeMasterKey) throw new Error("Vault is locked.");

		this.cachedItems = this.cachedItems.filter((i) => i.id !== id);
		await saveEncryptedVault(this.cachedItems, this.activeMasterKey);
		return true;
	}

	public async emptyTrash(): Promise<number> {
		if (!this.isUnlocked || !this.activeMasterKey) throw new Error("Vault is locked.");
		const before = this.cachedItems.length;
		this.cachedItems = this.cachedItems.filter((i) => !i.deletedAt);
		await saveEncryptedVault(this.cachedItems, this.activeMasterKey);
		return before - this.cachedItems.length;
	}

	public async bulkSoftDelete(ids: string[]): Promise<number> {
		if (!this.isUnlocked || !this.activeMasterKey) throw new Error("Vault is locked.");
		const idSet = new Set(ids);
		const now = Date.now();
		let count = 0;
		this.cachedItems = this.cachedItems.map((item) => {
			if (idSet.has(item.id) && !item.deletedAt) {
				count++;
				return { ...item, deletedAt: now, updatedAt: now };
			}
			return item;
		});
		await saveEncryptedVault(this.cachedItems, this.activeMasterKey);
		return count;
	}

	public async bulkUpdateFavorite(ids: string[], favorite: boolean): Promise<number> {
		if (!this.isUnlocked || !this.activeMasterKey) throw new Error("Vault is locked.");
		const idSet = new Set(ids);
		const now = Date.now();
		let count = 0;
		this.cachedItems = this.cachedItems.map((item) => {
			if (idSet.has(item.id)) {
				count++;
				return { ...item, favorite, updatedAt: now };
			}
			return item;
		});
		await saveEncryptedVault(this.cachedItems, this.activeMasterKey);
		return count;
	}

	public async bulkAddTag(ids: string[], tag: string): Promise<number> {
		if (!this.isUnlocked || !this.activeMasterKey) throw new Error("Vault is locked.");
		const cleanTag = tag.trim();
		if (!cleanTag) return 0;
		const idSet = new Set(ids);
		const now = Date.now();
		let count = 0;
		this.cachedItems = this.cachedItems.map((item) => {
			if (idSet.has(item.id)) {
				const hasTag = item.tags.some((t) => t.toLowerCase() === cleanTag.toLowerCase());
				if (!hasTag) {
					count++;
					return { ...item, tags: [...item.tags, cleanTag], updatedAt: now };
				}
			}
			return item;
		});
		await saveEncryptedVault(this.cachedItems, this.activeMasterKey);
		return count;
	}

	public async mergeItems(incoming: VaultItem[]): Promise<{ added: number; updated: number }> {
		if (!this.isUnlocked || !this.activeMasterKey) throw new Error("Vault is locked.");
		let added = 0;
		let updated = 0;
		const byId = new Map(this.cachedItems.map((item) => [item.id, item]));

		for (const inc of incoming) {
			const existing = byId.get(inc.id);
			if (!existing) {
				byId.set(inc.id, inc);
				added++;
			} else if ((inc.updatedAt || 0) > (existing.updatedAt || 0)) {
				byId.set(inc.id, inc);
				updated++;
			}
		}

		this.cachedItems = Array.from(byId.values());
		await saveEncryptedVault(this.cachedItems, this.activeMasterKey);
		return { added, updated };
	}

	public async reencryptWithCurrentKdf(masterPassword: string): Promise<void> {
		if (!this.isUnlocked || !this.activeMasterKey) throw new Error("Vault is locked.");
		const verified = await this.unlockVault(masterPassword);
		if (!verified) throw new Error("Incorrect master password.");

		const settings = getVaultSettings();
		const saltHex = generateSaltHex();
		const metadata: VaultMetadata = {
			vaultId: getVaultMetadata()?.vaultId || `vault-${Date.now()}`,
			version: 1,
			saltHex,
			params: {
				algorithm: "AES-256-GCM",
				kdf: "Argon2id",
				iterations: settings.argon2Iterations,
				memorySize: settings.argon2Memory,
				parallelism: settings.argon2Parallelism,
			},
		};

		const newKey = await deriveMasterKey(masterPassword, saltHex, metadata.params);
		saveVaultMetadata(metadata);
		await saveEncryptedVault(this.cachedItems, newKey);
		clearVaultBackup();
		this.activeMasterKey = newKey;
	}

	// Utility proxy methods
	public generateNewPassword(options?: Parameters<typeof generatePassword>[0]): string {
		return generatePassword(options);
	}

	public getPasswordEntropy(password: string): number {
		return calculatePasswordEntropy(password);
	}

	public getTotp(secret: string, period = 30) {
		return generateTotpStatus(secret, period);
	}

	public parseOtpauth(url: string) {
		return parseOtpauthUrl(url);
	}

	public async copySecret(text: string, durationSeconds = 30) {
		return await copySecretToClipboard(text, durationSeconds);
	}

	public async scanQrBlob(blob: Blob) {
		return await scanQrCodeFromBlob(blob);
	}

	public async openExtensionDirectory(): Promise<boolean> {
		try {
			if (!this.bridgeAuthToken) return false;
			const res = await fetch("http://localhost:48920/api/open-folder", {
				method: "POST",
				headers: {
					Authorization: `Bearer ${this.bridgeAuthToken}`,
				},
			});
			if (res.ok) {
				const data = await res.json();
				return Boolean(data.success);
			}
			return false;
		} catch {
			return false;
		}
	}

	public async openExternalUrl(url: string): Promise<boolean> {
		try {
			if (!this.bridgeAuthToken || !url || typeof url !== "string") return false;
			let cleanUrl = url.trim();
			if (!cleanUrl) return false;
			if (!/^https?:\/\//i.test(cleanUrl)) {
				cleanUrl = "https://" + cleanUrl;
			}
			new URL(cleanUrl);

			const res = await fetch("http://localhost:48920/api/open-url", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${this.bridgeAuthToken}`,
				},
				body: JSON.stringify({ url: cleanUrl }),
			});
			if (res.ok) {
				const data = await res.json();
				return Boolean(data.success);
			}
			return false;
		} catch {
			return false;
		}
	}

	public saveBackupToDisk(_fileName: string, _jsonStr: string): string | null {
		// In browser/webview contexts, disk saving is handled via File System Access API
		// or standard client download anchor.
		return null;
	}
}

export const vaultBackend = new VaultBackendAPI();
