import { vaultBackend } from "../../bun/vaultBackendApi";
import { getBridgeAuthHeaders } from "./bridgeToken";

/**
 * Normalizes and safely opens any website URL in the user's default system browser
 * (e.g. Chrome, Edge, Brave, Firefox) rather than rendering inside an embedded Electrobun webview.
 */
export async function openExternalUrl(rawUrl: string): Promise<boolean> {
	if (!rawUrl || typeof rawUrl !== "string") return false;
	let url = rawUrl.trim();
	if (!url) return false;

	// Ensure protocol is present
	if (!/^https?:\/\//i.test(url)) {
		url = "https://" + url;
	}

	try {
		new URL(url);
	} catch {
		console.warn("[BrowserOpener] Invalid URL format:", rawUrl);
		return false;
	}

	// 1. Direct call to vaultBackend if running in the unified Bun environment
	try {
		if (vaultBackend && typeof vaultBackend.openExternalUrl === "function") {
			const success = await vaultBackend.openExternalUrl(url);
			if (success) return true;
		}
	} catch (e) {
		console.warn("[BrowserOpener] Direct vaultBackend call failed, trying HTTP bridge:", e);
	}

	// 2. Call the background bridge server at localhost:48920
	try {
		const res = await fetch("http://localhost:48920/api/open-url", {
			method: "POST",
			headers: getBridgeAuthHeaders({ "Content-Type": "application/json" }),
			body: JSON.stringify({ url }),
		});
		if (res.ok) {
			const data = await res.json();
			if (data.success) return true;
		}
	} catch (err) {
		console.warn("[BrowserOpener] Bridge API call failed:", err);
	}

	// 3. Fallback for standalone/external browser tabs or environments where bridge is offline
	try {
		if (typeof window !== "undefined" && typeof window.open === "function") {
			const win = window.open(url, "_blank", "noopener,noreferrer");
			if (win) return true;
		}
	} catch (err) {
		console.error("[BrowserOpener] Window.open fallback failed:", err);
	}

	return false;
}
