import React, { useState } from "react";
import {
	CheckCircle2,
	AlertTriangle,
	ArrowRight,
	ExternalLink,
	ShieldAlert,
	Smartphone,
	Zap,
	Plus,
	CalendarClock,
} from "lucide-react";
import type { VaultItem, PasswordVaultItem, CardVaultItem } from "../../bun/types";
import {
	detectPasswordPatternIssues,
	evaluatePasswordStrength,
	generatePassword,
} from "../../bun/crypto/vaultCrypto";
import { VaultItemIcon } from "../components/VaultItemIcon";

interface DashboardOverviewProps {
	items: VaultItem[];
	onSelectItem: (id: string) => void;
	onOpenGenerator: () => void;
	onAdd2fa?: (issuer: string, accountName: string) => void;
	onFixPassword?: (item: PasswordVaultItem, newPassword: string) => void;
}

type IssueFilter = "all" | "weak" | "reused" | "no2fa" | "expiring";

export const DashboardOverview: React.FC<DashboardOverviewProps> = ({
	items,
	onSelectItem,
	onOpenGenerator,
	onAdd2fa,
	onFixPassword,
}) => {
	const [activeFilter, setActiveFilter] = useState<IssueFilter>("all");

	const passwordItems = items.filter((i): i is PasswordVaultItem => i.type === "password");
	const totpItems = items.filter((i) => i.type === "totp");
	const cardItems = items.filter((i): i is CardVaultItem => i.type === "card");

	let safeCount = 0;
	let weakCount = 0;
	let reusedCount = 0;
	let missing2faCount = 0;
	let weakOnlyCount = 0;
	let reusedOnlyCount = 0;
	let weakAndReusedCount = 0;

	const passFrequency = new Map<string, number>();
	passwordItems.forEach((item) => {
		if (!item.password) return;
		passFrequency.set(item.password, (passFrequency.get(item.password) || 0) + 1);
	});

	interface VulnerableAccount {
		item: PasswordVaultItem;
		isWeak: boolean;
		entropy: number;
		reuseCount: number;
		has2fa: boolean;
		patternIssues: string[];
	}

	const vulnerableAccounts: VulnerableAccount[] = [];

	passwordItems.forEach((item) => {
		const strength = evaluatePasswordStrength(item.password);
		const patternIssues = detectPasswordPatternIssues(item.password);
		const isWeak = strength.bits < 40 || patternIssues.length > 0;
		const reuseCount = item.password ? passFrequency.get(item.password) || 1 : 0;
		const isReused = reuseCount > 1;

		const itemDomain = (item.url || "").toLowerCase().replace(/^(https?:\/\/)?(www\.)?/, "").split("/")[0];
		const itemTitle = item.title.toLowerCase();
		const hasInline2fa = Boolean(item.totpSecret && item.totpSecret.trim());
		const hasLinked2fa = totpItems.some((totpItem) => {
			if (totpItem.type !== "totp") return false;
			const issuer = (totpItem.issuer || totpItem.title || "").toLowerCase();
			const account = (totpItem.accountName || "").toLowerCase();
			return (
				(itemDomain && (issuer.includes(itemDomain) || account.includes(itemDomain))) ||
				(itemTitle && (issuer.includes(itemTitle) || itemTitle.includes(issuer)))
			);
		});
		const has2fa = hasInline2fa || hasLinked2fa;

		if (isWeak) weakCount++;
		if (isReused) reusedCount++;
		if (!has2fa) missing2faCount++;

		if (!isWeak && !isReused) {
			safeCount++;
		} else if (isWeak && isReused) {
			weakAndReusedCount++;
		} else if (isWeak) {
			weakOnlyCount++;
		} else {
			reusedOnlyCount++;
		}

		if (isWeak || isReused || !has2fa) {
			vulnerableAccounts.push({
				item,
				isWeak,
				entropy: strength.bits,
				reuseCount,
				has2fa,
				patternIssues,
			});
		}
	});

	// Audit cards and IDs for expired or expiring within 90 days
	const nowMs = Date.now();
	const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000;
	const expiringCards = cardItems
		.map((card) => {
			if (!card.expirationDate) return null;
			const expMs = new Date(card.expirationDate).getTime();
			if (isNaN(expMs)) return null;
			const diffMs = expMs - nowMs;
			if (diffMs > ninetyDaysMs) return null;
			const daysLeft = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
			return { card, daysLeft, isExpired: diffMs < 0 };
		})
		.filter((x): x is { card: CardVaultItem; daysLeft: number; isExpired: boolean } => x !== null)
		.sort((a, b) => a.daysLeft - b.daysLeft);

	const totalPasswords = passwordItems.length;
	let score = 100;
	if (totalPasswords > 0) {
		const weakPenalty = weakCount * 25;
		const reusedPenalty = reusedCount * 20;
		const missing2faPenalty = missing2faCount * 5;
		const totalPenalty = (weakPenalty + reusedPenalty + missing2faPenalty) / totalPasswords;
		score = Math.max(15, Math.min(100, Math.round(100 - totalPenalty)));
	}

	const filteredAccounts = vulnerableAccounts.filter((acc) => {
		if (activeFilter === "weak") return acc.isWeak;
		if (activeFilter === "reused") return acc.reuseCount > 1;
		if (activeFilter === "no2fa") return !acc.has2fa;
		if (activeFilter === "expiring") return false;
		return true;
	});

	const handleResolve2fa = (item: PasswordVaultItem) => {
		if (onAdd2fa) {
			const domain = (item.url || "")
				.toLowerCase()
				.replace(/^(https?:\/\/)?(www\.)?/, "")
				.split("/")[0];
			const issuer = domain || item.title;
			onAdd2fa(issuer, item.username || "Account");
		} else {
			onSelectItem(item.id);
		}
	};

	const handleResolvePassword = (item: PasswordVaultItem) => {
		if (onFixPassword) {
			const newPass = generatePassword({ length: 20 });
			onFixPassword(item, newPass);
		} else {
			onSelectItem(item.id);
		}
	};

	const getStatusDescription = () => {
		if (totalPasswords === 0) return "No passwords stored in vault.";
		if (weakCount === 0 && reusedCount === 0 && missing2faCount === 0) {
			return "All passwords are strong with 2FA enabled and no reuse.";
		}
		if (weakCount === 0 && reusedCount === 0) {
			return `${missing2faCount} ${missing2faCount === 1 ? "account lacks" : "accounts lack"} 2FA.`;
		}
		if (weakCount > 0 && reusedCount > 0) {
			return `${weakCount} weak and ${reusedCount} reused passwords found.`;
		}
		if (reusedCount > 0) {
			return `${reusedCount} reused ${reusedCount === 1 ? "password" : "passwords"} detected.`;
		}
		return `${weakCount} weak ${weakCount === 1 ? "password" : "passwords"} detected.`;
	};

	// Mutually exclusive buckets guarantee stacked distribution sums strictly to 100%
	const safePct = totalPasswords > 0 ? (safeCount / totalPasswords) * 100 : 0;
	const reusedOnlyPct = totalPasswords > 0 ? (reusedOnlyCount / totalPasswords) * 100 : 0;
	const weakOnlyPct = totalPasswords > 0 ? (weakOnlyCount / totalPasswords) * 100 : 0;
	const bothPct = totalPasswords > 0 ? (weakAndReusedCount / totalPasswords) * 100 : 0;

	const totalIssueCount = vulnerableAccounts.length + expiringCards.length;

	return (
		<div className="flex-1 min-h-0 min-w-0 bg-[var(--background)] flex flex-col xl:flex-row h-full overflow-y-auto select-text text-zinc-200 p-5 md:p-6 gap-6 font-sans">
			<div className="flex-1 min-w-0 space-y-6">
				<div>
					<h1 className="text-base font-bold text-white tracking-tight">Password Health</h1>
					<p className="text-xs text-zinc-400 mt-0.5">
						Audit password strength, reuse, weak patterns, 2FA, and expiring documents.
					</p>
				</div>

				<div className="bg-[var(--surface)] border border-zinc-800 rounded-xl p-5 space-y-5">
					<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-800/80">
						<div className="flex items-center gap-4">
							<div className="relative w-14 h-16 flex items-center justify-center shrink-0">
								<svg
									viewBox="0 0 100 120"
									className={`w-full h-full ${
										score >= 80 ? "text-emerald-500" : score >= 50 ? "text-amber-500" : "text-red-500"
									}`}
								>
									<path
										d="M 50 8 L 90 26 V 68 C 90 94 50 112 50 112 C 50 112 10 94 10 68 V 26 Z"
										fill="none"
										stroke="currentColor"
										strokeWidth="4"
										strokeLinejoin="round"
									/>
								</svg>
								<span className="absolute text-xl font-bold text-white font-mono tnum tracking-tight">{score}</span>
							</div>

							<div>
								<div className="flex items-center gap-2">
									<h2 className="text-sm font-bold text-white tracking-tight">Vault Health</h2>
									<span
										className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold tracking-wider uppercase border ${
											score >= 85
												? "bg-emerald-950/60 text-emerald-400 border-emerald-800/60"
												: score >= 60
												? "bg-amber-950/60 text-amber-400 border-amber-800/60"
												: "bg-red-950/60 text-red-400 border-red-800/60"
										}`}
									>
										{score >= 85 ? "Good" : score >= 60 ? "Warning" : "Critical"}
									</span>
								</div>
								<p className="text-xs text-zinc-400 mt-1">{getStatusDescription()}</p>
							</div>
						</div>

						<button
							type="button"
							onClick={onOpenGenerator}
							className="self-start sm:self-center py-2 px-3.5 bg-[#18181b] hover:bg-zinc-800 text-zinc-200 hover:text-white border border-zinc-700 hover:border-emerald-500/50 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
						>
							<Zap className="w-3.5 h-3.5 text-emerald-400" />
							<span>Password Generator</span>
						</button>
					</div>

					<div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
						<button
							type="button"
							onClick={() => setActiveFilter("all")}
							className={`p-3 rounded-lg border text-left transition-colors ${
								activeFilter === "all"
									? "bg-[var(--elevated)] border-emerald-500/60"
									: "bg-[#0e0e10] border-zinc-800 hover:border-zinc-700"
							}`}
						>
							<span className="text-[10px] text-zinc-400 uppercase font-mono font-medium tracking-wider block mb-1">Safe</span>
							<span className="text-xl font-bold text-emerald-400 font-mono tnum block leading-tight">{safeCount}</span>
						</button>

						<button
							type="button"
							onClick={() => setActiveFilter("weak")}
							className={`p-3 rounded-lg border text-left transition-colors ${
								activeFilter === "weak"
									? "bg-[var(--elevated)] border-orange-500/60"
									: "bg-[#0e0e10] border-zinc-800 hover:border-orange-500/40"
							}`}
						>
							<span className="text-[10px] text-zinc-400 uppercase font-mono font-medium tracking-wider block mb-1">Weak</span>
							<span className="text-xl font-bold text-orange-400 font-mono tnum block leading-tight">{weakCount}</span>
						</button>

						<button
							type="button"
							onClick={() => setActiveFilter("reused")}
							className={`p-3 rounded-lg border text-left transition-colors ${
								activeFilter === "reused"
									? "bg-[var(--elevated)] border-amber-500/60"
									: "bg-[#0e0e10] border-zinc-800 hover:border-amber-500/40"
							}`}
						>
							<span className="text-[10px] text-zinc-400 uppercase font-mono font-medium tracking-wider block mb-1">Reused</span>
							<span className="text-xl font-bold text-amber-400 font-mono tnum block leading-tight">{reusedCount}</span>
						</button>

						<button
							type="button"
							onClick={() => setActiveFilter("no2fa")}
							className={`p-3 rounded-lg border text-left transition-colors ${
								activeFilter === "no2fa"
									? "bg-[var(--elevated)] border-sky-500/60"
									: "bg-[#0e0e10] border-zinc-800 hover:border-sky-500/40"
							}`}
						>
							<span className="text-[10px] text-zinc-400 uppercase font-mono font-medium tracking-wider block mb-1">No 2FA</span>
							<span className="text-xl font-bold text-sky-400 font-mono tnum block leading-tight">{missing2faCount}</span>
						</button>

						<button
							type="button"
							onClick={() => setActiveFilter("expiring")}
							className={`p-3 rounded-lg border text-left transition-colors ${
								activeFilter === "expiring"
									? "bg-[var(--elevated)] border-rose-500/60"
									: "bg-[#0e0e10] border-zinc-800 hover:border-rose-500/40"
							}`}
						>
							<span className="text-[10px] text-zinc-400 uppercase font-mono font-medium tracking-wider block mb-1">Expiring</span>
							<span className="text-xl font-bold text-rose-400 font-mono tnum block leading-tight">{expiringCards.length}</span>
						</button>
					</div>

					{totalPasswords > 0 && (
						<div className="pt-3 border-t border-zinc-800/80 space-y-2">
							<div className="flex justify-between items-center text-[11px] font-mono text-zinc-400">
								<span>Password Distribution</span>
								<span className="tnum text-zinc-300">{totalPasswords} passwords</span>
							</div>
							<div className="h-2 w-full bg-[var(--background)] rounded-full overflow-hidden flex gap-0.5 p-0.5 border border-zinc-800">
								{safeCount > 0 && (
									<div
										style={{ width: `${safePct}%` }}
										className="h-full bg-emerald-500 rounded-full"
										title={`Safe: ${safeCount}`}
									/>
								)}
								{reusedOnlyCount > 0 && (
									<div
										style={{ width: `${reusedOnlyPct}%` }}
										className="h-full bg-amber-400 rounded-full"
										title={`Reused only: ${reusedOnlyCount}`}
									/>
								)}
								{weakOnlyCount > 0 && (
									<div
										style={{ width: `${weakOnlyPct}%` }}
										className="h-full bg-orange-500 rounded-full"
										title={`Weak only: ${weakOnlyCount}`}
									/>
								)}
								{weakAndReusedCount > 0 && (
									<div
										style={{ width: `${bothPct}%` }}
										className="h-full bg-red-500 rounded-full"
										title={`Weak & Reused: ${weakAndReusedCount}`}
									/>
								)}
							</div>
						</div>
					)}
				</div>
			</div>

			<div className="w-full xl:w-[440px] shrink-0 space-y-4">
				<div className="flex items-center justify-between gap-2">
					<div className="flex items-center gap-2">
						<h2 className="text-sm font-bold text-white">Issues</h2>
						<span
							className={`px-2 py-0.5 rounded text-xs font-mono tnum border ${
								totalIssueCount > 0
									? "bg-amber-950/50 text-amber-400 border-amber-800/50 font-bold"
									: "bg-emerald-950/50 text-emerald-400 border-emerald-800/50"
							}`}
						>
							{totalIssueCount}
						</span>
					</div>

					<div className="flex items-center gap-1 bg-[var(--surface)] p-1 rounded-lg border border-zinc-800 text-[11px] font-mono">
						{(
							[
								{ id: "all", label: "All" },
								{ id: "weak", label: "Weak" },
								{ id: "reused", label: "Reused" },
								{ id: "no2fa", label: "2FA" },
								{ id: "expiring", label: "Cards" },
							] as const
						).map((tab) => (
							<button
								key={tab.id}
								type="button"
								onClick={() => setActiveFilter(tab.id)}
								className={`px-2 py-1 rounded transition-colors ${
									activeFilter === tab.id ? "bg-[var(--elevated)] text-white font-bold" : "text-zinc-400 hover:text-zinc-200"
								}`}
							>
								{tab.label}
							</button>
						))}
					</div>
				</div>

				<div className="space-y-3 max-h-[75vh] overflow-y-auto pr-1">
					{(activeFilter === "all" || activeFilter === "expiring") &&
						expiringCards.map(({ card, daysLeft, isExpired }) => (
							<div
								key={card.id}
								className="p-4 bg-[var(--surface)] border border-rose-900/50 rounded-xl space-y-2.5"
							>
								<div className="flex items-start justify-between gap-2">
									<div className="flex items-center gap-2.5 min-w-0">
										<div className="w-8 h-8 rounded-lg bg-[#18181b] border border-zinc-800 flex items-center justify-center shrink-0">
											<VaultItemIcon item={card} size="sm" />
										</div>
										<div className="min-w-0">
											<h4 className="text-xs font-bold text-white truncate">{card.title}</h4>
											<span className="text-[11px] text-zinc-400 font-mono truncate block">
												Expires {card.expirationDate}
											</span>
										</div>
									</div>
									<button
										type="button"
										onClick={() => onSelectItem(card.id)}
										aria-label={`Open ${card.title}`}
										className="p-1 text-zinc-400 hover:text-emerald-400 transition-colors"
									>
										<ExternalLink className="w-4 h-4" />
									</button>
								</div>
								<div className="flex items-center gap-2">
									<span
										className={`px-2 py-0.5 rounded text-[10px] font-mono font-medium flex items-center gap-1 border ${
											isExpired
												? "bg-red-950/60 text-red-300 border-red-800/60"
												: "bg-amber-950/60 text-amber-300 border-amber-800/60"
										}`}
									>
										<CalendarClock className="w-3 h-3" />
										{isExpired ? `Expired ${Math.abs(daysLeft)}d ago` : `Expires in ${daysLeft}d`}
									</span>
								</div>
							</div>
						))}

					{filteredAccounts.length === 0 && (activeFilter !== "expiring" || expiringCards.length === 0) && !(activeFilter === "all" && expiringCards.length > 0) ? (
						<div className="p-6 bg-[var(--surface)] border border-zinc-800 rounded-xl text-center space-y-2">
							<div className="w-10 h-10 rounded-full bg-emerald-500/10 text-emerald-400 flex items-center justify-center mx-auto">
								<CheckCircle2 className="w-5 h-5" />
							</div>
							<div>
								<h4 className="text-sm font-bold text-white">
									{activeFilter === "all" ? "No Issues" : `No ${activeFilter} issues`}
								</h4>
								<p className="text-xs text-zinc-400 mt-0.5">
									{activeFilter === "all"
										? "All passwords are strong with no reuse or expiring documents."
										: "No items match this filter."}
								</p>
							</div>
						</div>
					) : (
						filteredAccounts.map(({ item, isWeak, entropy, reuseCount, has2fa, patternIssues }) => {
							const needsPasswordFix = isWeak || reuseCount > 1;

							return (
								<div
									key={item.id}
									className="p-4 bg-[var(--surface)] border border-zinc-800 rounded-xl space-y-3 hover:border-zinc-700 transition-colors"
								>
									<div className="flex items-start justify-between gap-2">
										<div className="flex items-center gap-2.5 min-w-0">
											<div className="w-8 h-8 rounded-lg bg-[#18181b] border border-zinc-800 text-zinc-200 flex items-center justify-center shrink-0">
												<VaultItemIcon item={item} size="sm" />
											</div>
											<div className="min-w-0">
												<h4 className="text-xs font-bold text-white truncate">{item.title}</h4>
												<span className="text-[11px] text-zinc-400 font-mono truncate block">
													{item.username || "No username"}
												</span>
											</div>
										</div>

										<button
											type="button"
											onClick={() => onSelectItem(item.id)}
											aria-label={`Open ${item.title}`}
											className="p-1 text-zinc-400 hover:text-emerald-400 transition-colors"
											title="Open item"
										>
											<ExternalLink className="w-4 h-4" />
										</button>
									</div>

									<div className="flex flex-wrap gap-1.5 pt-0.5">
										{isWeak && (
											<span className="px-2 py-0.5 bg-red-950/60 text-red-300 border border-red-800/60 rounded text-[10px] font-mono font-medium flex items-center gap-1">
												<AlertTriangle className="w-3 h-3" />
												Weak ({entropy} bits)
											</span>
										)}
										{patternIssues.map((p) => (
											<span
												key={p}
												className="px-2 py-0.5 bg-rose-950/60 text-rose-300 border border-rose-800/60 rounded text-[10px] font-mono font-medium"
											>
												{p}
											</span>
										))}
										{reuseCount > 1 && (
											<span className="px-2 py-0.5 bg-amber-950/60 text-amber-300 border border-amber-800/60 rounded text-[10px] font-mono font-medium flex items-center gap-1">
												<ShieldAlert className="w-3 h-3" />
												Reused ({reuseCount}x)
											</span>
										)}
										{!has2fa && (
											<span className="px-2 py-0.5 bg-sky-950/60 text-sky-300 border border-sky-800/60 rounded text-[10px] font-mono font-medium flex items-center gap-1">
												<Smartphone className="w-3 h-3" />
												Needs 2FA
											</span>
										)}
									</div>

									<div className="grid grid-cols-2 gap-2 pt-1">
										{needsPasswordFix ? (
											<button
												type="button"
												onClick={() => handleResolvePassword(item)}
												className="py-1.5 px-3 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/40 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
												title="Generate and apply replacement password"
											>
												<Zap className="w-3.5 h-3.5 text-emerald-400" />
												<span>Fix Password</span>
											</button>
										) : (
											<button
												type="button"
												onClick={() => onSelectItem(item.id)}
												className="py-1.5 px-3 bg-[#18181b] hover:bg-zinc-800 text-zinc-300 border border-zinc-700 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
											>
												<span>View</span>
											</button>
										)}

										{!has2fa ? (
											<button
												type="button"
												onClick={() => handleResolve2fa(item)}
												className="py-1.5 px-3 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/40 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
												title="Create 2FA item"
											>
												<Plus className="w-3.5 h-3.5 text-sky-400" />
												<span>Add 2FA</span>
											</button>
										) : (
											<button
												type="button"
												onClick={() => onSelectItem(item.id)}
												className="py-1.5 px-3 bg-[#18181b] hover:bg-zinc-800 text-zinc-300 border border-zinc-700 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
											>
												<span>Edit</span>
												<ArrowRight className="w-3.5 h-3.5" />
											</button>
										)}
									</div>
								</div>
							);
						})
					)}
				</div>
			</div>
		</div>
	);
};
