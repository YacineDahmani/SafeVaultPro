const API_BASE = "http://localhost:48920/api";
let cachedAuthToken = "";

async function getAuthToken(forceRefresh = false) {
	if (cachedAuthToken && !forceRefresh) return cachedAuthToken;
	try {
		const res = await fetch(chrome.runtime.getURL("bridge-token.json"), { cache: "no-store" });
		if (res.ok) {
			const data = await res.json();
			if (data && typeof data.token === "string" && data.token.length >= 32) {
				cachedAuthToken = data.token;
				return cachedAuthToken;
			}
		}
	} catch (e) {
		console.warn("Failed to read bridge-token.json:", e);
	}
	return "";
}

async function authFetch(url, options = {}) {
	const token = await getAuthToken();
	if (!token) {
		throw new Error("Bridge token not configured. Open SafeVaultPro desktop app.");
	}
	const headers = new Headers(options.headers || {});
	headers.set("Authorization", `Bearer ${token}`);
	const res = await fetch(url, {
		...options,
		headers,
		cache: "no-store",
	});
	if (res.status === 401) {
		const refreshed = await getAuthToken(true);
		if (refreshed && refreshed !== token) {
			const retryHeaders = new Headers(options.headers || {});
			retryHeaders.set("Authorization", `Bearer ${refreshed}`);
			return fetch(url, {
				...options,
				headers: retryHeaders,
				cache: "no-store",
			});
		}
	}
	return res;
}

// Fetch state from local desktop server
async function fetchServerStatus() {
	try {
		const res = await authFetch(`${API_BASE}/status`);
		if (!res.ok) return { success: false, unlocked: false, connected: false };
		const data = await res.json();
		return { ...data, connected: true };
	} catch (e) {
		return { success: false, unlocked: false, connected: false };
	}
}

const ICON_STATES = {
	disconnected: {
		dotColor: "#ef4444",
		title: "SafeVaultPro — Disconnected (open desktop app)",
		dimAlpha: 0.6,
		grayscale: true,
	},
	locked: {
		dotColor: "#f59e0b",
		title: "SafeVaultPro — Vault locked",
		dimAlpha: 0.78,
		grayscale: false,
	},
	unlocked: {
		dotColor: "#10b981",
		title: "SafeVaultPro — Unlocked & ready",
		dimAlpha: 1,
		grayscale: false,
	},
};

const iconBitmapCache = new Map();
const iconImageDataCache = new Map();
let lastBadgeState = "";

async function getIconBitmap(size) {
	if (iconBitmapCache.has(size)) return iconBitmapCache.get(size);
	const res = await fetch(chrome.runtime.getURL(`icon-${size}.png`));
	const blob = await res.blob();
	const bitmap = await createImageBitmap(blob);
	iconBitmapCache.set(size, bitmap);
	return bitmap;
}

async function buildStatusIconData(stateKey) {
	if (iconImageDataCache.has(stateKey)) return iconImageDataCache.get(stateKey);
	const cfg = ICON_STATES[stateKey];
	const imageData = {};

	for (const size of [16, 32]) {
		const bitmap = await getIconBitmap(size);
		const canvas = new OffscreenCanvas(size, size);
		const ctx = canvas.getContext("2d");

		ctx.save();
		if (cfg.grayscale) ctx.filter = "grayscale(100%)";
		ctx.globalAlpha = cfg.dimAlpha;
		ctx.drawImage(bitmap, 0, 0, size, size);
		ctx.restore();

		// Small corner status dot with a dark ring so it reads cleanly on any toolbar theme
		const scale = size / 16;
		const r = 2.5 * scale;
		const cx = size - r - 0.5 * scale;
		const cy = size - r - 0.5 * scale;

		ctx.beginPath();
		ctx.arc(cx, cy, r + 1 * scale, 0, Math.PI * 2);
		ctx.fillStyle = "#0f172a";
		ctx.fill();

		ctx.beginPath();
		ctx.arc(cx, cy, r, 0, Math.PI * 2);
		ctx.fillStyle = cfg.dotColor;
		ctx.fill();

		imageData[size] = ctx.getImageData(0, 0, size, size);
	}

	iconImageDataCache.set(stateKey, imageData);
	return imageData;
}

// Apply action icon status dot and tooltip from a fetched status object
async function applyBadgeState(status) {
	const stateKey = !status?.connected
		? "disconnected"
		: !status.unlocked
			? "locked"
			: "unlocked";

	if (stateKey === lastBadgeState) return;
	lastBadgeState = stateKey;

	const cfg = ICON_STATES[stateKey];
	chrome.action.setBadgeText({ text: "" });
	chrome.action.setTitle({ title: cfg.title });

	if (typeof OffscreenCanvas !== "undefined") {
		try {
			const imageData = await buildStatusIconData(stateKey);
			await chrome.action.setIcon({ imageData });
		} catch (e) {
			console.warn("Failed to render status icon:", e);
		}
	}
}

// Update action icon status dot and tooltip based on desktop app connection
async function updateBadgeState() {
	const status = await fetchServerStatus();
	await applyBadgeState(status);
}

// Check status every 30 seconds (MV3 minimum alarm period)
chrome.alarms?.create("statusCheck", { periodInMinutes: 0.5 });
chrome.alarms?.onAlarm.addListener((alarm) => {
	if (alarm.name === "statusCheck") {
		updateBadgeState();
	}
});

chrome.runtime.onStartup?.addListener(() => updateBadgeState());
chrome.runtime.onInstalled?.addListener(() => updateBadgeState());

// Update badge on extension load
updateBadgeState();

// Message listener from content script and popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
	if (message.action === "GET_STATUS") {
		fetchServerStatus().then((status) => {
			applyBadgeState(status);
			sendResponse(status);
		});
		return true;
	}

	if (message.action === "QUERY_ITEMS") {
		let domain = message.domain || "";
		let protocol = "";
		// For content scripts, derive domain & protocol strictly from browser-verified sender URL
		if (sender?.tab) {
			const senderUrlStr = sender.url || sender.tab.url || "";
			try {
				const parsed = new URL(senderUrlStr);
				domain = parsed.hostname;
				protocol = parsed.protocol;
			} catch {
				sendResponse({ success: false, error: "Invalid sender origin" });
				return true;
			}
		}
		const q = sender?.tab ? "" : (message.q || "");
		const type = message.type || "all";
		const fieldType = message.fieldType || "";
		const url = `${API_BASE}/query?domain=${encodeURIComponent(domain)}&protocol=${encodeURIComponent(protocol)}&q=${encodeURIComponent(q)}&type=${encodeURIComponent(type)}&fieldType=${encodeURIComponent(fieldType)}`;

		authFetch(url)
			.then((res) => res.json())
			.then((data) => sendResponse(data))
			.catch((err) => sendResponse({ success: false, error: err.message || "Failed to reach desktop application." }));
		return true;
	}

	if (message.action === "GET_TOTP") {
		const { itemId, secret } = message;
		authFetch(`${API_BASE}/totp`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ itemId, secret }),
		})
			.then((res) => res.json())
			.then((data) => sendResponse(data))
			.catch((err) => sendResponse({ success: false, error: err.message }));
		return true;
	}

	if (message.action === "GENERATE_PASSWORD") {
		const { length, uppercase, numbers, symbols } = message;
		const safeLen = Math.min(Math.max(parseInt(length, 10) || 16, 8), 128);
		const url = `${API_BASE}/generate?length=${safeLen}&uppercase=${uppercase !== false}&numbers=${numbers !== false}&symbols=${symbols !== false}`;
		authFetch(url)
			.then((res) => res.json())
			.then((data) => sendResponse(data))
			.catch((err) => sendResponse({ success: false, error: err.message }));
		return true;
	}

	if (message.action === "SAVE_PASSWORD") {
		const { id, title, username, password, notes } = message;
		const verifiedUrl = sender?.tab ? (sender.url || sender.tab.url || "") : (message.url || "");
		authFetch(`${API_BASE}/save-password`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ id, title, username, password, url: verifiedUrl, notes }),
		})
			.then((res) => res.json())
			.then((data) => sendResponse(data))
			.catch((err) => sendResponse({ success: false, error: err.message }));
		return true;
	}
});
