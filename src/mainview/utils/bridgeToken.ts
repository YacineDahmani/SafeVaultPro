import { vaultBackend } from "../../bun/vaultBackendApi";

let runtimeBridgeToken = "";

function initBridgeToken(): void {
	if (typeof window === "undefined") return;

	const preloaded = (window as unknown as { __SAFEVAULT_BRIDGE_TOKEN__?: unknown }).__SAFEVAULT_BRIDGE_TOKEN__;
	if (typeof preloaded === "string" && preloaded.startsWith("sv_tok_")) {
		runtimeBridgeToken = preloaded;
		vaultBackend.setBridgeAuthToken(preloaded);
		return;
	}

	const hash = window.location.hash || "";
	if (!hash) return;

	const params = new URLSearchParams(hash.replace(/^#/, ""));
	const token = params.get("bridgeToken");
	if (token && token.startsWith("sv_tok_")) {
		runtimeBridgeToken = token;
		vaultBackend.setBridgeAuthToken(token);
		params.delete("bridgeToken");
		const remainingHash = params.toString();
		const cleanUrl = `${window.location.pathname}${window.location.search}${remainingHash ? `#${remainingHash}` : ""}`;
		try {
			window.history.replaceState(null, "", cleanUrl);
		} catch {}
	}
}

initBridgeToken();

export function getBridgeAuthToken(): string {
	return runtimeBridgeToken || vaultBackend.getBridgeAuthToken();
}

export function getBridgeAuthHeaders(extra: Record<string, string> = {}): Record<string, string> {
	const token = getBridgeAuthToken();
	if (!token) return { ...extra };
	return {
		...extra,
		Authorization: `Bearer ${token}`,
	};
}
