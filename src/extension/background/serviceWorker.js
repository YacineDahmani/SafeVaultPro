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

// Update action badge state based on desktop app connection
async function updateBadgeState() {
	const status = await fetchServerStatus();
	if (!status.connected) {
		chrome.action.setBadgeText({ text: "OFF" });
		chrome.action.setBadgeBackgroundColor({ color: "#ef4444" });
	} else if (!status.unlocked) {
		chrome.action.setBadgeText({ text: "LOCK" });
		chrome.action.setBadgeBackgroundColor({ color: "#f59e0b" });
	} else {
		chrome.action.setBadgeText({ text: "ON" });
		chrome.action.setBadgeBackgroundColor({ color: "#10b981" });
	}
}

// Check status every 15 seconds
chrome.alarms?.create("statusCheck", { periodInMinutes: 0.25 });
chrome.alarms?.onAlarm.addListener((alarm) => {
	if (alarm.name === "statusCheck") {
		updateBadgeState();
	}
});

// Update badge on extension load
updateBadgeState();

// Message listener from content script and popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
	if (message.action === "GET_STATUS") {
		fetchServerStatus().then((status) => sendResponse(status));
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
