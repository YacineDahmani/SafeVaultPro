import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { vaultBackend } from "../vaultBackendApi";
import type { VaultItem } from "../types";
import {
	isWindowMaximized,
	maximizeWindow,
	unmaximizeWindow,
	toggleMaximize,
	minimizeWindow,
	hideToTray,
	restoreFromTray,
	handleMinimize,
	handleCloseOrMinimize,
	forceQuitApp,
} from "./windowManager";
import { DEFAULT_SETTINGS, type VaultSettings } from "../db/settingsStorage";
import { updateTrayStatus } from "./trayService";
import { openInDefaultBrowser, openExtensionFolder, resolveExtensionDir, resolveExtensionDirs } from "./urlOpener";

const PORT = 48920;

function getAppDataDir(): string {
	const appDataDir = process.env.LOCALAPPDATA
		? path.join(process.env.LOCALAPPDATA, "com.safevaultpro.app")
		: path.join(process.env.HOME || process.cwd(), ".safevaultpro");

	if (!fs.existsSync(appDataDir)) {
		fs.mkdirSync(appDataDir, { recursive: true, mode: 0o700 });
	}
	return appDataDir;
}

function loadOrGenerateBridgeToken(): string {
	const appTokenPath = path.join(getAppDataDir(), "bridge-token.json");

	let token = "";
	try {
		if (fs.existsSync(appTokenPath)) {
			const raw = JSON.parse(fs.readFileSync(appTokenPath, "utf-8"));
			if (typeof raw?.token === "string" && raw.token.length >= 64 && raw.token.startsWith("sv_tok_")) {
				token = raw.token;
			}
		}
	} catch {}

	if (!token) {
		token = `sv_tok_${crypto.randomBytes(32).toString("hex")}`;
		try {
			fs.writeFileSync(appTokenPath, JSON.stringify({ token }, null, 2), { encoding: "utf-8", mode: 0o600 });
		} catch (e) {
			console.warn("[Bridge] Failed to persist bridge token:", e);
		}
	}

	// Mirror machine-unique token to all detected unpacked extension directories (dev & packaged)
	for (const extDir of resolveExtensionDirs()) {
		try {
			const extTokenPath = path.join(extDir, "bridge-token.json");
			fs.writeFileSync(extTokenPath, JSON.stringify({ token }, null, 2), { encoding: "utf-8", mode: 0o600 });
		} catch (e) {
			console.warn("[Bridge] Failed to mirror bridge token to extension dir:", extDir, e);
		}
	}

	return token;
}

const bridgeAuthToken = loadOrGenerateBridgeToken();
vaultBackend.setBridgeAuthToken(bridgeAuthToken);

export function getBridgeAuthToken(): string {
	return bridgeAuthToken;
}

function timingSafeTokenEqual(provided: string, expected: string): boolean {
	if (!provided || !expected) return false;
	const a = Buffer.from(provided, "utf-8");
	const b = Buffer.from(expected, "utf-8");
	if (a.length !== b.length) return false;
	return crypto.timingSafeEqual(a, b);
}

// Single-use short-lived tickets for EventSource (/api/events)
const sseTickets = new Map<string, number>();

function issueSseTicket(): string {
	const now = Date.now();
	for (const [k, exp] of sseTickets) {
		if (exp <= now) sseTickets.delete(k);
	}
	if (sseTickets.size > 64) sseTickets.clear();
	const ticket = crypto.randomBytes(24).toString("hex");
	sseTickets.set(ticket, now + 30_000);
	return ticket;
}

function consumeSseTicket(ticket: string | null): boolean {
	if (!ticket) return false;
	const exp = sseTickets.get(ticket);
	if (!exp) return false;
	sseTickets.delete(ticket);
	return exp > Date.now();
}

function getSettingsFilePath(): string {
	try {
		return path.join(getAppDataDir(), "user-settings.json");
	} catch {
		return path.resolve(process.cwd(), "src", "bun", "db", "user-settings.json");
	}
}

const ALLOWED_AUTO_LOCK = new Set(["never", "1", "5", "15", "30", "60"]);
const ALLOWED_LANDING_VIEWS = new Set(["all", "dashboard", "favorites"]);

function sanitizeSettingsPatch(input: unknown): Partial<VaultSettings> {
	if (!input || typeof input !== "object" || Array.isArray(input)) {
		throw new Error("Invalid settings payload");
	}
	const src = input as Record<string, unknown>;
	const out: Partial<VaultSettings> = {};

	if (typeof src.autoLockTimeout === "string" && ALLOWED_AUTO_LOCK.has(src.autoLockTimeout)) {
		out.autoLockTimeout = src.autoLockTimeout as VaultSettings["autoLockTimeout"];
	}
	if (typeof src.lockOnSleep === "boolean") out.lockOnSleep = src.lockOnSleep;
	if (typeof src.lockOnWindowBlur === "boolean") out.lockOnWindowBlur = src.lockOnWindowBlur;
	if (typeof src.clipboardTimeout === "number" && Number.isFinite(src.clipboardTimeout)) {
		out.clipboardTimeout = Math.min(Math.max(Math.floor(src.clipboardTimeout), 5), 300);
	}
	if (typeof src.wipeClipboardOnLock === "boolean") out.wipeClipboardOnLock = src.wipeClipboardOnLock;
	if (typeof src.argon2Memory === "number" && Number.isFinite(src.argon2Memory)) {
		out.argon2Memory = Math.min(Math.max(Math.floor(src.argon2Memory), 16384), 524288);
	}
	if (typeof src.argon2Iterations === "number" && Number.isFinite(src.argon2Iterations)) {
		out.argon2Iterations = Math.min(Math.max(Math.floor(src.argon2Iterations), 2), 20);
	}
	if (typeof src.argon2Parallelism === "number" && Number.isFinite(src.argon2Parallelism)) {
		out.argon2Parallelism = Math.min(Math.max(Math.floor(src.argon2Parallelism), 1), 8);
	}
	if (typeof src.defaultLandingView === "string" && ALLOWED_LANDING_VIEWS.has(src.defaultLandingView)) {
		out.defaultLandingView = src.defaultLandingView as VaultSettings["defaultLandingView"];
	}
	if (typeof src.autoBackupEnabled === "boolean") out.autoBackupEnabled = src.autoBackupEnabled;
	if (src.lastBackupTimestamp === null || (typeof src.lastBackupTimestamp === "number" && Number.isFinite(src.lastBackupTimestamp))) {
		out.lastBackupTimestamp = src.lastBackupTimestamp;
	}
	if (typeof src.minimizeToTray === "boolean") out.minimizeToTray = src.minimizeToTray;

	return out;
}

const SETTINGS_FILE_PATH = getSettingsFilePath();

let currentSettings: VaultSettings = { ...DEFAULT_SETTINGS };

try {
	if (fs.existsSync(SETTINGS_FILE_PATH)) {
		const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE_PATH, "utf-8"));
		currentSettings = { ...DEFAULT_SETTINGS, ...raw };
	}
} catch (e) {
	console.warn("[Bridge] Using default settings:", e);
}

function saveSettingsToDisk(settings: Partial<VaultSettings>): VaultSettings {
	currentSettings = { ...currentSettings, ...settings };
	try {
		fs.writeFileSync(SETTINGS_FILE_PATH, JSON.stringify(currentSettings, null, 2), "utf-8");
	} catch (e) {
		console.warn("[Bridge] Could not save settings to disk:", e);
	}
	return currentSettings;
}

let syncedUnlocked = false;
let syncedItems: VaultItem[] = [];
let pendingAppItems: VaultItem[] = [];
const sseClients = new Set<ReadableStreamDefaultController<Uint8Array>>();

export function broadcastSSE(data: any) {
	const encoder = new TextEncoder();
	const payload = encoder.encode(`data: ${JSON.stringify(data)}\n\n`);
	for (const client of sseClients) {
		try {
			client.enqueue(payload);
		} catch {
			sseClients.delete(client);
		}
	}
}

const MULTI_TENANT_OR_SLD_SUFFIXES = new Set([
	"co.uk", "org.uk", "gov.uk", "ac.uk", "com.dz", "edu.dz", "gov.dz",
	"com.au", "net.au", "co.nz", "co.jp", "com.br", "co.in", "com.mx",
	"com.tr", "co.za", "com.sg", "com.hk", "com.tw", "com.cn", "com.ar",
	"github.io", "gitlab.io", "vercel.app", "netlify.app", "herokuapp.com",
	"pages.dev", "workers.dev", "web.app", "firebaseapp.com", "appspot.com",
	"amazonaws.com", "azurewebsites.net", "onrender.com", "railway.app", "fly.dev",
]);

function extractBaseDomain(rawUrlOrHost: string): string {
	if (!rawUrlOrHost) return "";
	const clean = rawUrlOrHost
		.toLowerCase()
		.trim()
		.replace(/^(https?:\/\/)?(www\.)?/, "")
		.split("/")[0]
		.split(":")[0];
	const parts = clean.split(".");
	if (parts.length <= 2) return clean;
	const lastTwo = parts.slice(-2).join(".");
	if (MULTI_TENANT_OR_SLD_SUFFIXES.has(lastTwo) && parts.length >= 3) {
		return parts.slice(-3).join(".");
	}
	return parts.slice(-2).join(".");
}

// Known authentication alias clusters (e.g. Google services share credentials)
const AUTH_ALIAS_CLUSTERS: string[][] = [
	["google.com", "accounts.google.com", "mail.google.com", "myaccount.google.com", "youtube.com", "gmail.com"],
	["microsoft.com", "login.microsoftonline.com", "live.com", "login.live.com", "outlook.com", "office.com", "microsoftonline.com"],
	["apple.com", "appleid.apple.com", "icloud.com"],
	["amazon.com", "amazon.co.uk", "amazon.de", "amazon.fr", "amazon.ca", "amazon.es", "amazon.it"],
	["yahoo.com", "login.yahoo.com", "mail.yahoo.com"],
	["github.com", "gist.github.com"],
	["dzds.dz", "sso.dzds.dz", "app.dzairdigitalservices.dz", "dzairdigitalservices.dz"],
];

function matchDomain(itemUrl: string | undefined, domain: string, requestProtocol = ""): boolean {
	if (!itemUrl || !domain) return false;
	const cleanDomain = domain.toLowerCase().replace(/^(https?:\/\/)?(www\.)?/, "").split("/")[0].split(":")[0];
	const cleanItemUrl = itemUrl.toLowerCase().replace(/^(https?:\/\/)?(www\.)?/, "").split("/")[0].split(":")[0];

	if (!cleanDomain || !cleanItemUrl) return false;

	// Never serve credentials stored for HTTPS to an insecure HTTP page (except localhost)
	const itemIsHttps = /^https:\/\//i.test(itemUrl.trim()) || !/^http:\/\//i.test(itemUrl.trim());
	const isLocal = cleanDomain === "localhost" || cleanDomain === "127.0.0.1";
	if (requestProtocol === "http:" && itemIsHttps && !isLocal) {
		return false;
	}

	if (cleanItemUrl === cleanDomain) return true;
	if (cleanItemUrl.endsWith("." + cleanDomain) || cleanDomain.endsWith("." + cleanItemUrl)) return true;

	const base1 = extractBaseDomain(cleanDomain);
	const base2 = extractBaseDomain(cleanItemUrl);
	if (base1 && base2 && base1 === base2) return true;

	for (const cluster of AUTH_ALIAS_CLUSTERS) {
		const inCluster1 = cluster.some((c) => cleanDomain === c || cleanDomain.endsWith("." + c) || base1 === c);
		const inCluster2 = cluster.some((c) => cleanItemUrl === c || cleanItemUrl.endsWith("." + c) || base2 === c);
		if (inCluster1 && inCluster2) return true;
	}

	return false;
}

const PINNED_EXTENSION_ID = process.env.SAFEVAULT_EXTENSION_ID?.trim() || "";

function isAllowedOrigin(origin: string | null): boolean {
	if (!origin) return true;
	if (origin.startsWith("views://")) return true;
	if (origin.startsWith("chrome-extension://") || origin.startsWith("moz-extension://")) {
		if (!PINNED_EXTENSION_ID) return true;
		return origin === `chrome-extension://${PINNED_EXTENSION_ID}` || origin === `moz-extension://${PINNED_EXTENSION_ID}`;
	}
	if (process.env.NODE_ENV !== "production" && (origin === "http://localhost:5173" || origin === "http://127.0.0.1:5173")) {
		return true;
	}
	return false;
}

function handleCors(req?: Request): Headers {
	const headers = new Headers();
	const origin = req?.headers.get("Origin");
	if (origin && isAllowedOrigin(origin)) {
		headers.set("Access-Control-Allow-Origin", origin);
		headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
		headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-SafeVault-Token");
	}
	return headers;
}

function isAuthorized(req: Request): boolean {
	const authHeader = req.headers.get("Authorization") || req.headers.get("X-SafeVault-Token") || "";
	const token = authHeader.replace(/^Bearer\s+/i, "").trim();
	return timingSafeTokenEqual(token, bridgeAuthToken);
}

export function startExtensionServer() {
	try {
		const server = Bun.serve({
			port: PORT,
			hostname: "127.0.0.1",
			async fetch(req) {
				const url = new URL(req.url);
				const origin = req.headers.get("Origin");

				// Block cross-origin requests from arbitrary web pages
				if (origin && !isAllowedOrigin(origin)) {
					return new Response(
						JSON.stringify({ success: false, error: "Cross-origin access forbidden" }),
						{ status: 403, headers: { "Content-Type": "application/json" } }
					);
				}

				const headers = handleCors(req);
				headers.set("Content-Type", "application/json");

				if (req.method === "OPTIONS") {
					return new Response(null, { headers, status: 204 });
				}

				// SSE event stream accepts either Bearer token or a single-use ticket from /api/events-ticket
				if (url.pathname === "/api/events" && req.method === "GET") {
					if (!isAuthorized(req) && !consumeSseTicket(url.searchParams.get("ticket"))) {
						return new Response(JSON.stringify({ success: false, error: "Unauthorized" }), { headers, status: 401 });
					}
					let clientController: ReadableStreamDefaultController<Uint8Array>;
					const stream = new ReadableStream<Uint8Array>({
						start(controller) {
							clientController = controller;
							sseClients.add(controller);
							const encoder = new TextEncoder();
							controller.enqueue(encoder.encode(": connected\n\n"));
						},
						cancel() {
							sseClients.delete(clientController);
						},
					});

					const sseHeaders = handleCors(req);
					sseHeaders.set("Content-Type", "text/event-stream");
					sseHeaders.set("Cache-Control", "no-cache");
					sseHeaders.set("Connection", "keep-alive");

					return new Response(stream, { headers: sseHeaders });
				}

				// Centralized authentication gate: every remaining endpoint requires a valid Bearer token
				if (!isAuthorized(req)) {
					return new Response(
						JSON.stringify({ success: false, error: "Unauthorized" }),
						{ headers, status: 401 }
					);
				}

				if (url.pathname === "/api/events-ticket" && req.method === "POST") {
					return new Response(
						JSON.stringify({ success: true, ticket: issueSseTicket() }),
						{ headers }
					);
				}

				// Sync endpoint called by UI when locking/unlocking/updating secrets
				if (url.pathname === "/api/sync" && req.method === "POST") {
					try {
						const body = (await req.json()) as { unlocked?: boolean; items?: VaultItem[] };
						if (typeof body.unlocked === "boolean") {
							syncedUnlocked = body.unlocked;
							updateTrayStatus(body.unlocked);
							if (body.unlocked && Array.isArray(body.items)) {
								const pendingIds = new Set(pendingAppItems.map((p) => p.id));
								const unpersisted = syncedItems.filter(
									(i) => pendingIds.has(i.id) && !body.items!.some((bi) => bi.id === i.id)
								);
								syncedItems = [...unpersisted, ...body.items];
							} else if (!body.unlocked) {
								syncedItems = [];
							}
						}
						return new Response(
							JSON.stringify({
								success: true,
								unlocked: syncedUnlocked,
								pendingItems: pendingAppItems,
							}),
							{ headers }
						);
					} catch (e) {
						return new Response(JSON.stringify({ success: false, error: "Invalid payload" }), { headers, status: 400 });
					}
				}

				// Pending items endpoint for desktop app to query queued credentials
				if (url.pathname === "/api/pending-items" && req.method === "GET") {
					const isUnlockedNow = vaultBackend.getUnlockStatus() || syncedUnlocked;
					if (!isUnlockedNow) {
						return new Response(
							JSON.stringify({ success: false, error: "Vault is locked. Cannot access pending items.", items: [] }),
							{ headers, status: 401 }
						);
					}
					return new Response(
						JSON.stringify({ success: true, items: pendingAppItems }),
						{ headers }
					);
				}

				// Acknowledge that desktop app has encrypted and saved pending items
				if (url.pathname === "/api/ack-pending" && req.method === "POST") {
					try {
						const body = (await req.json()) as { ids?: string[] };
						if (Array.isArray(body.ids)) {
							const ackSet = new Set(body.ids);
							pendingAppItems = pendingAppItems.filter((i) => !ackSet.has(i.id));
						}
						return new Response(
							JSON.stringify({ success: true, remaining: pendingAppItems.length }),
							{ headers }
						);
					} catch (e) {
						return new Response(JSON.stringify({ success: false, error: "Invalid payload" }), { headers, status: 400 });
					}
				}

				// Window action endpoint (minimize, maximize, unmaximize, close, hideToTray, restoreFromTray) from TitleBar & Tray
				if (url.pathname === "/api/window-action" && req.method === "POST") {
					try {
						const body = (await req.json()) as { action?: string; minimizeToTray?: boolean };
						let isMax = false;

						if (body.action === "minimize") {
							const shouldTray = typeof body.minimizeToTray === "boolean"
								? body.minimizeToTray
								: Boolean(currentSettings.minimizeToTray);
							const minResult = handleMinimize(undefined, shouldTray);
							isMax = isWindowMaximized();
							return new Response(
								JSON.stringify({
									success: true,
									isMaximized: isMax,
									action: minResult.action,
									minimizedToTray: minResult.action === "hidden",
								}),
								{ headers }
							);
						} else if (body.action === "maximize" || body.action === "toggleMaximize") {
							isMax = toggleMaximize();
						} else if (body.action === "unmaximize") {
							isMax = unmaximizeWindow();
						} else if (body.action === "forceMaximize") {
							isMax = maximizeWindow();
						} else if (body.action === "hideToTray") {
							hideToTray();
						} else if (body.action === "restoreFromTray") {
							restoreFromTray();
						} else if (body.action === "close") {
							forceQuitApp();
							return new Response(
								JSON.stringify({
									success: true,
									isMaximized: false,
									action: "closed",
								}),
								{ headers }
							);
						} else {
							isMax = isWindowMaximized();
						}

						return new Response(JSON.stringify({ success: true, isMaximized: isMax }), { headers });
					} catch (e) {
						console.error("[WindowAction] Error:", e);
						return new Response(JSON.stringify({ success: false, error: "Invalid window action" }), { headers, status: 400 });
					}
				}

				// Settings management endpoints (syncs user preferences including minimizeToTray)
				if (url.pathname === "/api/settings") {
					if (req.method === "GET") {
						return new Response(JSON.stringify({ success: true, settings: currentSettings }), { headers });
					}
					if (req.method === "POST") {
						try {
							const sanitized = sanitizeSettingsPatch(await req.json());
							const updated = saveSettingsToDisk(sanitized);
							return new Response(JSON.stringify({ success: true, settings: updated }), { headers });
						} catch (e) {
							return new Response(JSON.stringify({ success: false, error: "Invalid settings payload" }), { headers, status: 400 });
						}
					}
				}

				// Query window state endpoint (returns real-time computed isMaximized state)
				if (url.pathname === "/api/window-state") {
					try {
						const isMax = isWindowMaximized();
						return new Response(JSON.stringify({ success: true, isMaximized: isMax }), { headers });
					} catch (e) {
						return new Response(JSON.stringify({ success: true, isMaximized: false }), { headers });
					}
				}

				if (url.pathname === "/api/status") {
					const isUnlocked = vaultBackend.getUnlockStatus() || syncedUnlocked;
					const isConfigured = vaultBackend.isConfigured() || syncedUnlocked;
					const extensionPath = resolveExtensionDir();
					return new Response(
						JSON.stringify({
							success: true,
							unlocked: isUnlocked,
							isConfigured,
							extensionPath,
						}),
						{ headers }
					);
				}

				// Open extension directory in OS file manager endpoint
				if (url.pathname === "/api/open-folder" && req.method === "POST") {
					const opened = openExtensionFolder();
					return new Response(
						JSON.stringify({ success: opened }),
						{ headers }
					);
				}

				// Open URL in system default browser endpoint (POST only)
				if (url.pathname === "/api/open-url" && req.method === "POST") {
					let targetUrl = "";
					try {
						const body = (await req.json()) as { url?: string };
						targetUrl = body.url || "";
					} catch {}
					const opened = openInDefaultBrowser(targetUrl);
					return new Response(
						JSON.stringify({ success: opened }),
						{ headers }
					);
				}

				const isUnlocked = vaultBackend.getUnlockStatus() || syncedUnlocked;

				// All secret-handling endpoints require the vault to be unlocked
				if (!isUnlocked) {
					return new Response(
						JSON.stringify({
							success: false,
							error: "Vault is locked. Please unlock SafeVaultPro application.",
							unlocked: false,
						}),
						{ headers, status: 401 }
					);
				}

				// Auto-save password endpoint called by browser extension on registration/submit
				if (url.pathname === "/api/save-password" && req.method === "POST") {
					try {
						const body = (await req.json()) as {
							id?: string;
							title?: string;
							username?: string;
							password?: string;
							url?: string;
							notes?: string;
						};

						if (!body.password || typeof body.password !== "string") {
							return new Response(
								JSON.stringify({ success: false, error: "Password is required" }),
								{ headers, status: 400 }
							);
						}

						const cleanDomain = (body.url || "")
							.toLowerCase()
							.replace(/^(https?:\/\/)?(www\.)?/, "")
							.split("/")[0]
							.split(":")[0];

						const itemTitle = body.title || (cleanDomain ? `${cleanDomain} Account` : "Saved Login");

						const allItems = syncedItems.length > 0 ? syncedItems : (vaultBackend.getUnlockStatus() ? vaultBackend.getItems() : []);
						let existingItem: VaultItem | undefined;
						if (body.id) {
							const byId = allItems.find((i) => i.id === body.id && i.type === "password");
							if (byId && (!(byId as any).url || (cleanDomain && matchDomain((byId as any).url, cleanDomain)))) {
								existingItem = byId;
							}
						}
						if (!existingItem && cleanDomain) {
							existingItem = allItems.find(
								(i) =>
									i.type === "password" &&
									((i as any).username || "").toLowerCase() === (body.username || "").toLowerCase() &&
									matchDomain((i as any).url, cleanDomain)
							);
						}

						const itemId = existingItem ? existingItem.id : `ext-item-${Date.now()}`;

						const itemToSave = {
							id: itemId,
							type: "password" as const,
							title: existingItem ? existingItem.title : itemTitle,
							username: body.username || (existingItem ? (existingItem as any).username : ""),
							password: body.password,
							url: body.url || (existingItem ? (existingItem as any).url : ""),
							favorite: existingItem ? existingItem.favorite : false,
							tags: existingItem ? existingItem.tags : ["Extension", "Auto-Saved"],
							notes: body.notes || `Automatically captured & saved from browser extension on ${new Date().toLocaleDateString()}.`,
							createdAt: existingItem ? existingItem.createdAt : Date.now(),
							updatedAt: Date.now(),
						};

						let savedItem = itemToSave;
						if (vaultBackend.getUnlockStatus()) {
							savedItem = await vaultBackend.saveItem(itemToSave);
						}

						const idx = syncedItems.findIndex((i) => i.id === itemId);
						if (idx >= 0) {
							syncedItems[idx] = savedItem;
						} else {
							syncedItems.unshift(savedItem);
						}

						const pIdx = pendingAppItems.findIndex((i) => i.id === itemId);
						if (pIdx >= 0) {
							pendingAppItems[pIdx] = savedItem;
						} else {
							pendingAppItems.push(savedItem);
						}

						broadcastSSE({
							type: "ITEM_SAVED",
							item: savedItem,
						});

						return new Response(
							JSON.stringify({
								success: true,
								queued: false,
								item: savedItem,
							}),
							{ headers }
						);
					} catch (err: any) {
						console.error("[SavePassword] Error saving item:", err);
						return new Response(
							JSON.stringify({ success: false, error: "Failed to save item" }),
							{ headers, status: 500 }
						);
					}
				}

				// Query endpoint (matches items for domain, query term, or field type)
				if (url.pathname === "/api/query") {
					const domain = url.searchParams.get("domain") || "";
					const protocol = url.searchParams.get("protocol") || "";
					const query = url.searchParams.get("q") || "";
					const typeFilter = url.searchParams.get("type") || "all";
					const fieldType = url.searchParams.get("fieldType") || "";

					const allItems = syncedItems.length > 0 ? syncedItems : vaultBackend.getItems();
					let matches: VaultItem[] = [];

					if (query) {
						const cleanQ = query.toLowerCase();
						matches = allItems.filter((item) => {
							const searchTarget = `${item.title} ${(item as any).username || ""} ${(item as any).url || ""} ${(item as any).notes || ""} ${(item as any).cardholderName || ""} ${(item as any).number || ""} ${(item as any).firstName || ""} ${(item as any).lastName || ""} ${(item as any).fullName || ""} ${(item as any).firstNameArabic || ""} ${(item as any).lastNameArabic || ""} ${(item as any).fullNameArabic || ""} ${(item as any).nin || ""} ${(item as any).nationalId || ""} ${(item as any).city || ""} ${(item as any).stateProvince || ""} ${(item as any).country || ""}`.toLowerCase();
							return searchTarget.includes(cleanQ);
						});
					} else if (fieldType && (fieldType.startsWith("card_") || fieldType === "card")) {
						const cards = allItems.filter(
							(i) =>
								i.type === "card" &&
								(i as any).subtype !== "passport" &&
								(i as any).subtype !== "id_card" &&
								(i as any).subtype !== "drivers_license"
						);
						const domainCards = cards.filter((i) => (i as any).url && matchDomain((i as any).url, domain, protocol));
						matches = domainCards.length > 0 ? domainCards : cards;
					} else if (fieldType === "totp") {
						matches = allItems.filter((i) => i.type === "totp");
					} else if (fieldType === "identity_docs" || fieldType === "document") {
						matches = allItems.filter(
							(i) => i.type === "card" && ((i as any).subtype === "id_card" || (i as any).subtype === "passport")
						);
					} else if (fieldType === "personal") {
						matches = allItems.filter((i) => i.type === "personal_info");
					} else if (domain) {
						matches = allItems.filter((item) => {
							if (item.type === "password" && matchDomain(item.url, domain, protocol)) {
								return true;
							}
							if ((item as any).url && matchDomain((item as any).url, domain, protocol)) {
								return true;
							}
							if (typeFilter !== "password" && typeFilter !== "all") {
								return item.type === typeFilter;
							}
							return false;
						});
					} else {
						matches = [];
					}

					return new Response(
						JSON.stringify({
							success: true,
							domain,
							count: matches.length,
							items: matches,
						}),
						{ headers }
					);
				}

				// Live TOTP endpoint (POST JSON body so secrets never appear in URL query strings)
				if (url.pathname === "/api/totp" && req.method === "POST") {
					try {
						const body = (await req.json()) as { itemId?: string; secret?: string };
						let secret = body.secret || "";
						if (body.itemId) {
							const allItems = syncedItems.length > 0 ? syncedItems : vaultBackend.getItems();
							const item = allItems.find((i) => i.id === body.itemId && i.type === "totp");
							if (item && item.type === "totp") {
								secret = item.secret;
							}
						}
						if (!secret) {
							return new Response(
								JSON.stringify({ success: false, error: "Missing TOTP itemId or secret" }),
								{ headers, status: 400 }
							);
						}
						const totpInfo = vaultBackend.getTotp(secret);
						return new Response(JSON.stringify({ success: true, ...totpInfo }), { headers });
					} catch {
						return new Response(
							JSON.stringify({ success: false, error: "Invalid TOTP payload" }),
							{ headers, status: 400 }
						);
					}
				}

				// Password generator endpoint
				if (url.pathname === "/api/generate") {
					const rawLength = parseInt(url.searchParams.get("length") || "16", 10);
					const length = Number.isFinite(rawLength) ? Math.min(Math.max(rawLength, 8), 128) : 16;
					const useUppercase = url.searchParams.get("uppercase") !== "false";
					const useNumbers = url.searchParams.get("numbers") !== "false";
					const useSymbols = url.searchParams.get("symbols") !== "false";

					const password = vaultBackend.generateNewPassword({
						length,
						uppercase: useUppercase,
						numbers: useNumbers,
						symbols: useSymbols,
					});
					const entropy = vaultBackend.getPasswordEntropy(password);

					return new Response(
						JSON.stringify({ success: true, password, entropy }),
						{ headers }
					);
				}

				return new Response(
					JSON.stringify({ success: false, error: "Endpoint not found" }),
					{ headers, status: 404 }
				);
			},
		});

		console.log(`[SafeVaultPro Extension Bridge] Listening on http://localhost:${PORT}`);

		// Background OS sleep/wake detection (independent of webview throttling)
		let lastHeartbeatTime = Date.now();
		setInterval(() => {
			const now = Date.now();
			if (now - lastHeartbeatTime > 15000) {
				broadcastSSE({
					type: "SYSTEM_SLEEP",
					timestamp: now,
				});
			}
			lastHeartbeatTime = now;
		}, 3000);

		return server;
	} catch (error) {
		console.error("[SafeVaultPro Extension Bridge] Failed to start server:", error);
		return null;
	}
}
