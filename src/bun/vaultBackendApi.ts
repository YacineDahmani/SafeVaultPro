import {
	calculatePasswordEntropy,
	deriveMasterKey,
	generatePassword,
	generateSaltHex,
} from "./crypto/vaultCrypto";
import {
	filterVaultItems,
	getVaultMetadata,
	loadEncryptedVault,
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
			const items = await loadEncryptedVault(key);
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

	public getItems(query = "", filterType: "all" | VaultItemType | "favorites" = "all"): VaultItem[] {
		if (!this.isUnlocked) throw new Error("Vault is locked.");
		return filterVaultItems(this.cachedItems, query, filterType);
	}

	public async saveItem(item: VaultItem): Promise<VaultItem> {
		if (!this.isUnlocked || !this.activeMasterKey) throw new Error("Vault is locked.");

		const existingIndex = this.cachedItems.findIndex((i) => i.id === item.id);
		const updatedItem = {
			...item,
			updatedAt: Date.now(),
		};

		if (existingIndex >= 0) {
			this.cachedItems[existingIndex] = updatedItem;
		} else {
			this.cachedItems.unshift(updatedItem);
		}

		await saveEncryptedVault(this.cachedItems, this.activeMasterKey);
		return updatedItem;
	}

	public async deleteItem(id: string): Promise<boolean> {
		if (!this.isUnlocked || !this.activeMasterKey) throw new Error("Vault is locked.");

		this.cachedItems = this.cachedItems.filter((i) => i.id !== id);
		await saveEncryptedVault(this.cachedItems, this.activeMasterKey);
		return true;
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
