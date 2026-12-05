import type { VaultItem } from "../../bun/types";

export interface ImportParseResult {
	format: "bitwarden-json" | "csv";
	items: VaultItem[];
	skipped: number;
}

function parseCsvRows(text: string): string[][] {
	const rows: string[][] = [];
	let currentRow: string[] = [];
	let currentCell = "";
	let inQuotes = false;

	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		const next = text[i + 1];

		if (inQuotes) {
			if (ch === '"' && next === '"') {
				currentCell += '"';
				i++;
			} else if (ch === '"') {
				inQuotes = false;
			} else {
				currentCell += ch;
			}
		} else if (ch === '"') {
			inQuotes = true;
		} else if (ch === ",") {
			currentRow.push(currentCell);
			currentCell = "";
		} else if (ch === "\n" || ch === "\r") {
			if (ch === "\r" && next === "\n") i++;
			currentRow.push(currentCell);
			if (currentRow.some((cell) => cell.trim() !== "")) {
				rows.push(currentRow);
			}
			currentRow = [];
			currentCell = "";
		} else {
			currentCell += ch;
		}
	}

	if (currentCell.length > 0 || currentRow.length > 0) {
		currentRow.push(currentCell);
		if (currentRow.some((cell) => cell.trim() !== "")) {
			rows.push(currentRow);
		}
	}

	return rows;
}

function parseBitwardenJson(raw: any): ImportParseResult {
	const now = Date.now();
	const items: VaultItem[] = [];
	let skipped = 0;

	const sourceItems = Array.isArray(raw?.items) ? raw.items : [];
	for (let idx = 0; idx < sourceItems.length; idx++) {
		const entry = sourceItems[idx];
		if (!entry || typeof entry !== "object") {
			skipped++;
			continue;
		}

		const title = String(entry.name || "Imported Item").trim();
		const notes = typeof entry.notes === "string" ? entry.notes : "";
		const favorite = Boolean(entry.favorite);
		const base = {
			id: `imp-bw-${now}-${idx}`,
			title,
			favorite,
			tags: ["Imported"],
			notes,
			createdAt: now,
			updatedAt: now,
		};

		if (entry.type === 1 && entry.login) {
			items.push({
				...base,
				type: "password",
				username: String(entry.login.username || ""),
				password: String(entry.login.password || ""),
				url: String(entry.login.uris?.[0]?.uri || ""),
				totpSecret: typeof entry.login.totp === "string" ? entry.login.totp.trim() || undefined : undefined,
			});
		} else if (entry.type === 2) {
			items.push({
				...base,
				type: "note",
				content: notes,
			});
		} else if (entry.type === 3 && entry.card) {
			const exp =
				entry.card.expYear && entry.card.expMonth
					? `${entry.card.expYear}-${String(entry.card.expMonth).padStart(2, "0")}-01`
					: "";
			items.push({
				...base,
				type: "card",
				subtype: "credit_card",
				cardholderName: String(entry.card.cardholderName || ""),
				number: String(entry.card.number || ""),
				cvv: String(entry.card.code || ""),
				expirationDate: exp,
			});
		} else {
			skipped++;
		}
	}

	return { format: "bitwarden-json", items, skipped };
}

function parseCsvImport(text: string): ImportParseResult {
	const rows = parseCsvRows(text);
	if (rows.length < 2) {
		throw new Error("CSV file has no data rows.");
	}

	const headers = rows[0].map((h) => h.trim().toLowerCase());
	const col = (candidates: string[]) => headers.findIndex((h) => candidates.includes(h));

	const titleIdx = col(["name", "title", "service", "website", "site"]);
	const urlIdx = col(["url", "login_uri", "website", "origin_url", "hostname"]);
	const userIdx = col(["username", "login_username", "user", "email", "login"]);
	const passIdx = col(["password", "login_password", "pass"]);
	const noteIdx = col(["notes", "note", "extra", "comment"]);
	const totpIdx = col(["login_totp", "totp", "otp", "2fa"]);

	if (passIdx === -1 && userIdx === -1) {
		throw new Error("Could not find username or password columns in CSV header.");
	}

	const now = Date.now();
	const items: VaultItem[] = [];
	let skipped = 0;

	for (let r = 1; r < rows.length; r++) {
		const row = rows[r];
		const url = urlIdx >= 0 ? (row[urlIdx] || "").trim() : "";
		const username = userIdx >= 0 ? (row[userIdx] || "").trim() : "";
		const password = passIdx >= 0 ? (row[passIdx] || "").trim() : "";
		const notes = noteIdx >= 0 ? (row[noteIdx] || "").trim() : "";
		const totpSecret = totpIdx >= 0 ? (row[totpIdx] || "").trim() : "";

		if (!password && !username && !url) {
			skipped++;
			continue;
		}

		let title = titleIdx >= 0 ? (row[titleIdx] || "").trim() : "";
		if (!title && url) {
			title = url.replace(/^(https?:\/\/)?(www\.)?/i, "").split("/")[0];
		}
		if (!title) title = username || `Imported Login #${r}`;

		items.push({
			id: `imp-csv-${now}-${r}`,
			type: "password",
			title,
			username,
			password,
			url: url || undefined,
			totpSecret: totpSecret || undefined,
			favorite: false,
			tags: ["Imported"],
			notes: notes || undefined,
			createdAt: now,
			updatedAt: now,
		});
	}

	return { format: "csv", items, skipped };
}

export function parseExternalVaultFile(fileName: string, content: string): ImportParseResult {
	const trimmed = content.trim();
	if (fileName.toLowerCase().endsWith(".json") || trimmed.startsWith("{")) {
		const parsed = JSON.parse(trimmed);
		if (Array.isArray(parsed?.items)) {
			return parseBitwardenJson(parsed);
		}
		throw new Error("Unsupported JSON format. Expected a Bitwarden export JSON with an items array.");
	}
	return parseCsvImport(trimmed);
}
