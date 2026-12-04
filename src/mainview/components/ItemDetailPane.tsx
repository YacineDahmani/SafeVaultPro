import React, { useState, useEffect, useRef } from "react";
import {
	Eye,
	EyeOff,
	Copy,
	Check,
	Edit,
	Trash2,
	Star,
	ExternalLink,
	Lock,
	ArrowLeft,
	Download,
	History,
	ChevronDown,
	ChevronUp,
	RotateCcw,
	AlertTriangle,
	KeyRound,
	CheckSquare,
	Square,
} from "lucide-react";
import type { VaultItem } from "../../bun/types";
import { detectPasswordPatternIssues, evaluatePasswordStrength } from "../../bun/crypto/vaultCrypto";
import { vaultBackend } from "../../bun/vaultBackendApi";
import { useWindowVisibility } from "../hooks/useWindowVisibility";
import { openExternalUrl } from "../utils/browserOpener";
import { VaultItemIcon } from "./VaultItemIcon";

interface ItemDetailPaneProps {
	item: VaultItem | null;
	onEdit: (item: VaultItem) => void;
	onDelete: (id: string) => void;
	onRestore?: (id: string) => void;
	onPermanentDelete?: (id: string) => void;
	onUpdateItem?: (item: VaultItem) => Promise<unknown>;
	onToggleFavorite: (id: string) => void;
	onCopySecret: (text: string, label?: string) => void;
	onBack?: () => void;
}

export const ItemDetailPane: React.FC<ItemDetailPaneProps> = ({
	item,
	onEdit,
	onDelete,
	onRestore,
	onPermanentDelete,
	onUpdateItem,
	onToggleFavorite,
	onCopySecret,
	onBack,
}) => {
	const [revealedFields, setRevealedFields] = useState<Record<string, boolean>>({});
	const [copiedField, setCopiedField] = useState<string | null>(null);
	const [showHistory, setShowHistory] = useState(false);
	const autoMaskTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	const [totpStatus, setTotpStatus] = useState({
		code: "000000",
		formattedCode: "000 000",
		remainingSeconds: 30,
		progressPercent: 100,
	});

	const { isVisible } = useWindowVisibility();

	// Reset revealed secrets and collapsible panels whenever the selected item changes
	useEffect(() => {
		setRevealedFields({});
		setShowHistory(false);
		if (autoMaskTimerRef.current) {
			clearTimeout(autoMaskTimerRef.current);
			autoMaskTimerRef.current = null;
		}
	}, [item?.id]);

	// Automatically re-mask any revealed secrets after 20s
	useEffect(() => {
		const hasAnyRevealed = Object.values(revealedFields).some(Boolean);
		if (autoMaskTimerRef.current) {
			clearTimeout(autoMaskTimerRef.current);
			autoMaskTimerRef.current = null;
		}
		if (hasAnyRevealed) {
			autoMaskTimerRef.current = setTimeout(() => {
				setRevealedFields({});
				autoMaskTimerRef.current = null;
			}, 20000);
		}
		return () => {
			if (autoMaskTimerRef.current) {
				clearTimeout(autoMaskTimerRef.current);
			}
		};
	}, [revealedFields]);

	const activeTotpSecret =
		item?.type === "totp"
			? item.secret
			: item?.type === "password" && item.totpSecret
			? item.totpSecret
			: null;
	const activeTotpPeriod =
		item?.type === "totp"
			? item.period || 30
			: item?.type === "password"
			? item.totpPeriod || 30
			: 30;

	useEffect(() => {
		if (!activeTotpSecret || !isVisible) return;

		const updateTotp = () => {
			const status = vaultBackend.getTotp(activeTotpSecret, activeTotpPeriod);
			setTotpStatus(status);
		};

		updateTotp();
		const interval = setInterval(updateTotp, 1000);
		return () => clearInterval(interval);
	}, [activeTotpSecret, activeTotpPeriod, isVisible]);

	if (!item) {
		return (
			<div className="flex-1 bg-[#09090b] flex flex-col items-center justify-center p-8 text-center text-slate-500">
				<div className="w-16 h-16 rounded-2xl bg-[#131315] border border-slate-800 flex items-center justify-center text-slate-600 mb-4">
					<Lock className="w-8 h-8" />
				</div>
				<h3 className="text-sm font-semibold text-slate-400 mb-1">No item selected</h3>
				<p className="text-xs max-w-xs text-slate-600">
					Select an item from the list to view or edit details.
				</p>
			</div>
		);
	}

	const toggleReveal = (fieldName: string) => {
		setRevealedFields((prev) => ({ ...prev, [fieldName]: !prev[fieldName] }));
	};

	const handleCopy = (text: string, label: string) => {
		onCopySecret(text, label);
		setCopiedField(label);
		setTimeout(() => setCopiedField(null), 2000);
	};

	const renderEntropyBar = (password: string) => {
		const strength = evaluatePasswordStrength(password);
		const patternIssues = detectPasswordPatternIssues(password);

		return (
			<div className="p-4 bg-[var(--surface)] border border-zinc-800 rounded-xl space-y-2.5">
				<div className="flex justify-between items-center text-xs">
					<span className="text-zinc-400 font-medium">Strength</span>
					<span className={`font-semibold font-mono tnum ${strength.color}`}>
						{strength.bits} bits • {strength.label}
					</span>
				</div>
				<div className="grid grid-cols-4 gap-1.5 h-1.5">
					{[1, 2, 3, 4].map((seg) => (
						<div
							key={seg}
							className={`h-full rounded-full transition-colors ${
								seg <= strength.level ? strength.bg : "bg-zinc-800"
							}`}
						/>
					))}
				</div>
				{patternIssues.length > 0 && (
					<div className="flex flex-wrap gap-1.5 pt-1">
						{patternIssues.map((issue) => (
							<span
								key={issue}
								className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-800/60 text-amber-300 text-[10px] font-mono flex items-center gap-1"
							>
								<AlertTriangle className="w-3 h-3" />
								{issue}
							</span>
						))}
					</div>
				)}
			</div>
		);
	};

	const isTrashed = Boolean(item.deletedAt);

	return (
		<div className="flex-1 min-w-0 bg-[var(--background)] flex flex-col h-full overflow-hidden select-text text-zinc-200">
			<div className="shrink-0 p-4 sm:p-6 border-b border-zinc-800/80 flex items-center justify-between bg-[var(--surface)] z-10">
				<div className="flex items-center gap-3 min-w-0">
					{onBack && (
						<button
							type="button"
							onClick={onBack}
							aria-label="Back to list"
							className="md:hidden p-2 rounded-lg bg-[var(--elevated)] border border-zinc-800 text-zinc-400 hover:text-white transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
							title="Back to list"
						>
							<ArrowLeft className="w-4 h-4" />
						</button>
					)}
					<div className="w-10 h-10 rounded-xl bg-[var(--elevated)] border border-zinc-800 flex items-center justify-center shrink-0">
						<VaultItemIcon item={item} size="md" />
					</div>

					<div className="min-w-0">
						<div className="flex items-center gap-2">
							<h1 className="text-base font-bold text-white tracking-tight truncate">{item.title}</h1>
							<span className="px-2 py-0.5 bg-[var(--elevated)] text-zinc-400 border border-zinc-800 rounded text-[10px] font-mono uppercase shrink-0">
								{item.type}
							</span>
						</div>
						<p className="text-xs text-zinc-500 font-mono mt-0.5">
							{isTrashed && item.deletedAt
								? `Deleted: ${new Date(item.deletedAt).toLocaleDateString()}`
								: `Updated: ${new Date(item.updatedAt || item.createdAt).toLocaleDateString()}`}
						</p>
					</div>
				</div>

				<div className="flex items-center gap-2 shrink-0">
					{isTrashed ? (
						<>
							{onRestore && (
								<button
									type="button"
									onClick={() => onRestore(item.id)}
									className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-[#003824] rounded-lg text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
								>
									<RotateCcw className="w-3.5 h-3.5" />
									<span>Restore</span>
								</button>
							)}
							{onPermanentDelete && (
								<button
									type="button"
									onClick={() => onPermanentDelete(item.id)}
									className="flex items-center gap-1.5 px-3 py-1.5 bg-red-950/60 hover:bg-red-900/70 text-red-300 border border-red-800/70 rounded-lg text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
								>
									<Trash2 className="w-3.5 h-3.5" />
									<span>Delete Forever</span>
								</button>
							)}
						</>
					) : (
						<>
							<button
								type="button"
								onClick={() => onToggleFavorite(item.id)}
								aria-label={item.favorite ? "Remove from favorites" : "Add to favorites"}
								className={`p-2 rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
									item.favorite
										? "bg-amber-950/30 border-amber-500/50 text-amber-400"
										: "bg-[var(--elevated)] border-zinc-800 text-zinc-400 hover:text-white"
								}`}
								title="Toggle Favorite"
							>
								<Star className={`w-4 h-4 ${item.favorite ? "fill-amber-400" : ""}`} />
							</button>

							<button
								type="button"
								onClick={() => onEdit(item)}
								className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--elevated)] hover:bg-zinc-800 text-zinc-200 border border-zinc-700 rounded-lg text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
							>
								<Edit className="w-3.5 h-3.5" />
								<span className="hidden sm:inline">Edit</span>
							</button>

							<button
								type="button"
								onClick={() => onDelete(item.id)}
								aria-label="Move item to trash"
								className="p-2 rounded-lg bg-[var(--elevated)] hover:bg-red-950/50 text-zinc-400 hover:text-red-400 border border-zinc-800 hover:border-red-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
								title="Move to Trash"
							>
								<Trash2 className="w-4 h-4" />
							</button>
						</>
					)}
				</div>
			</div>

			{/* Main Content Body (Dedicated Scroll Container) */}
			<div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-6 max-w-4xl">
				{/* 1. PASSWORD TYPE */}
				{item.type === "password" && (
					<div className="space-y-4">
						{/* Username field */}
						<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
							<label className="text-[11px] font-medium text-slate-400 uppercase tracking-wider font-mono">
								Username / Email
							</label>
							<div className="flex items-center justify-between">
								<span className="font-mono text-sm text-white select-all">
									{item.username || "—"}
								</span>
								{item.username && (
									<button
										onClick={() => handleCopy(item.username, "Username")}
										className="p-1.5 rounded hover:bg-[#1c1b1d] text-slate-400 hover:text-emerald-400 transition-colors"
									>
										{copiedField === "Username" ? (
											<Check className="w-4 h-4 text-emerald-400" />
										) : (
											<Copy className="w-4 h-4" />
										)}
									</button>
								)}
							</div>
						</div>

						{/* Password field with reveal toggle */}
						<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
							<label className="text-[11px] font-medium text-slate-400 uppercase tracking-wider font-mono">
								Password Secret
							</label>
							<div className="flex items-center justify-between gap-4">
								<span className="font-mono text-base text-emerald-400 tracking-wider select-all">
									{revealedFields["password"] ? item.password : "••••••••••••••••"}
								</span>
								<div className="flex items-center gap-1">
									<button
										onClick={() => toggleReveal("password")}
										className="p-1.5 rounded hover:bg-[#1c1b1d] text-slate-400 hover:text-white transition-colors"
									>
										{revealedFields["password"] ? (
											<EyeOff className="w-4 h-4" />
										) : (
											<Eye className="w-4 h-4" />
										)}
									</button>
									<button
										onClick={() => handleCopy(item.password, "Password")}
										className="p-1.5 rounded hover:bg-[#1c1b1d] text-slate-400 hover:text-emerald-400 transition-colors"
									>
										{copiedField === "Password" ? (
											<Check className="w-4 h-4 text-emerald-400" />
										) : (
											<Copy className="w-4 h-4" />
										)}
									</button>
								</div>
							</div>
						</div>

						{/* Website URL */}
						{item.url && (
							<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
								<label className="text-[11px] font-medium text-slate-400 uppercase tracking-wider font-mono">
									Website Address
								</label>
								<div className="flex items-center justify-between">
									<a
										href={item.url}
										onClick={(e) => {
											e.preventDefault();
											if (item.url) openExternalUrl(item.url);
										}}
										className="text-xs text-blue-400 hover:text-blue-300 hover:underline font-mono flex items-center gap-1.5 cursor-pointer"
										title="Open in default browser"
									>
										<span>{item.url}</span>
										<ExternalLink className="w-3.5 h-3.5" />
									</a>
									<button
										onClick={() => handleCopy(item.url || "", "URL")}
										className="p-1.5 rounded hover:bg-[#1c1b1d] text-slate-400 hover:text-emerald-400 transition-colors"
										title="Copy URL"
									>
										<Copy className="w-4 h-4" />
									</button>
								</div>
							</div>
						)}

						{/* Inline 2FA Authenticator (if attached to login) */}
						{item.totpSecret && (
							<div className="p-4 bg-[var(--surface)] border border-zinc-800 rounded-xl flex items-center justify-between gap-4">
								<div className="space-y-1">
									<label className="text-[11px] font-medium text-zinc-400 uppercase tracking-wider font-mono block">
										One-Time Password (2FA)
									</label>
									<div className="text-2xl font-mono font-bold tracking-widest text-emerald-400 tnum select-all">
										{totpStatus.formattedCode}
									</div>
								</div>
								<div className="flex items-center gap-3">
									<span className={`text-xs font-mono tnum ${totpStatus.remainingSeconds <= 5 ? "text-red-400 font-bold" : "text-zinc-400"}`}>
										{totpStatus.remainingSeconds}s
									</span>
									<button
										type="button"
										onClick={() => handleCopy(totpStatus.code, "2FA Code")}
										aria-label="Copy 2FA code"
										className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-[#003824] font-bold rounded-lg text-xs transition-colors flex items-center gap-1.5"
									>
										{copiedField === "2FA Code" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
										<span>Copy</span>
									</button>
								</div>
							</div>
						)}

						{/* Security Entropy Audit */}
						{renderEntropyBar(item.password)}

						{/* Password History */}
						{item.passwordHistory && item.passwordHistory.length > 0 && (
							<div className="p-4 bg-[var(--surface)] border border-zinc-800 rounded-xl space-y-2">
								<button
									type="button"
									onClick={() => setShowHistory((v) => !v)}
									className="w-full flex items-center justify-between text-xs font-mono text-zinc-300 hover:text-white transition-colors"
								>
									<span className="flex items-center gap-2 uppercase tracking-wider text-[11px] text-zinc-400">
										<History className="w-3.5 h-3.5 text-emerald-400" />
										Password History ({item.passwordHistory.length})
									</span>
									{showHistory ? <ChevronUp className="w-4 h-4 text-zinc-500" /> : <ChevronDown className="w-4 h-4 text-zinc-500" />}
								</button>
								{showHistory && (
									<div className="pt-2 space-y-1.5 border-t border-zinc-800/80">
										{item.passwordHistory.map((entry, idx) => {
											const histKey = `hist-${idx}`;
											return (
												<div key={entry.changedAt + idx} className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-lg bg-[var(--background)] border border-zinc-800/80 text-xs font-mono">
													<div className="min-w-0">
														<div className="text-zinc-200 truncate">
															{revealedFields[histKey] ? entry.password : "••••••••••••"}
														</div>
														<div className="text-[10px] text-zinc-500">
															Replaced {new Date(entry.changedAt).toLocaleString()}
														</div>
													</div>
													<div className="flex items-center gap-1 shrink-0">
														<button
															type="button"
															onClick={() => toggleReveal(histKey)}
															aria-label="Toggle historical password visibility"
															className="p-1 text-zinc-400 hover:text-white"
														>
															{revealedFields[histKey] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
														</button>
														<button
															type="button"
															onClick={() => handleCopy(entry.password, `Previous Password #${idx + 1}`)}
															aria-label="Copy historical password"
															className="p-1 text-zinc-400 hover:text-emerald-400"
														>
															<Copy className="w-3.5 h-3.5" />
														</button>
													</div>
												</div>
											);
										})}
									</div>
								)}
							</div>
						)}
					</div>
				)}

				{/* 2. CARD / IDENTITY DOCUMENT TYPE */}
				{item.type === "card" && (
					<div className="space-y-6">
						<div className="w-full h-52 rounded-2xl p-6 bg-gradient-to-br from-zinc-900 via-[#1c1b1d] to-[#09090b] border border-zinc-700/80 shadow-xl relative overflow-hidden flex flex-col justify-between text-white">
							<div className="absolute top-0 right-0 w-48 h-48 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none" />

							<div className="flex justify-between items-start relative z-10">
								<div>
									<span className="text-[10px] font-mono uppercase tracking-widest text-slate-400">
										{item.country || "OFFICIAL IDENTIFICATION"}
									</span>
									<h2 className="text-base font-bold tracking-wide">{item.title}</h2>
								</div>
								<span className="px-2.5 py-1 bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 rounded text-[11px] font-mono font-bold uppercase">
									{item.subtype.replace("_", " ")}
								</span>
							</div>

							<div className="space-y-1 relative z-10 my-auto">
								<span className="text-[10px] text-slate-400 uppercase tracking-widest font-mono">
									Document Number
								</span>
								<div className="text-xl font-mono tracking-widest text-emerald-400 font-bold select-all">
									{revealedFields["cardNumber"]
										? item.number
										: item.number.replace(/\d(?=\d{4})/g, "•")}
								</div>
							</div>

							<div className="flex justify-between items-end relative z-10 text-xs font-mono">
								<div>
									<span className="text-[9px] text-slate-400 block uppercase">Cardholder Name</span>
									<span className="font-semibold uppercase tracking-wider">{item.cardholderName}</span>
								</div>
								{item.expirationDate && (
									<div>
										<span className="text-[9px] text-slate-400 block uppercase">Expires</span>
										<span className="font-semibold text-emerald-300">{item.expirationDate}</span>
									</div>
								)}
							</div>
						</div>

						{/* Field details */}
						<div className="grid grid-cols-2 gap-4">
							<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
								<label className="text-[11px] font-medium text-slate-400 uppercase tracking-wider font-mono">
									Full Card Number / ID
								</label>
								<div className="flex items-center justify-between">
									<span className="font-mono text-sm text-white select-all">
										{revealedFields["cardNumber"] ? item.number : item.number.replace(/\d(?=\d{4})/g, "•")}
									</span>
									<div className="flex items-center gap-1">
										<button
											onClick={() => toggleReveal("cardNumber")}
											className="p-1 text-slate-400 hover:text-white"
										>
											{revealedFields["cardNumber"] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
										</button>
										<button
											onClick={() => handleCopy(item.number, "Document Number")}
											className="p-1 text-slate-400 hover:text-emerald-400"
										>
											<Copy className="w-4 h-4" />
										</button>
									</div>
								</div>
							</div>

							{/* Credit card: Show CVV / CVC (copyable) */}
							{item.subtype === "credit_card" ? (
								(item.cvv || item.pin) && (
									<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
										<label className="text-[11px] font-medium text-slate-400 uppercase tracking-wider font-mono">
											CVV / CVC
										</label>
										<div className="flex items-center justify-between">
											<span className="font-mono text-sm text-emerald-400 select-all">
												{revealedFields["cvv"] ? (item.cvv || item.pin) : "•••"}
											</span>
											<div className="flex items-center gap-1">
												<button onClick={() => toggleReveal("cvv")} className="p-1 text-slate-400 hover:text-white">
													{revealedFields["cvv"] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
												</button>
												<button
													onClick={() => handleCopy(item.cvv || item.pin || "", "CVV")}
													className="p-1 text-slate-400 hover:text-emerald-400"
													title="Copy CVV"
												>
													{copiedField === "CVV" ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
												</button>
											</div>
										</div>
									</div>
								)
							) : (
								/* Non-credit card ID/Passport: Show NIN if available */
								(item.nin || item.pin) && (
									<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
										<label className="text-[11px] font-medium text-slate-400 uppercase tracking-wider font-mono">
											NIN
										</label>
										<div className="flex items-center justify-between">
											<span className="font-mono text-sm text-emerald-400 select-all">
												{revealedFields["nin"] ? (item.nin || item.pin) : "••••••••••••"}
											</span>
											<div className="flex items-center gap-1">
												<button onClick={() => toggleReveal("nin")} className="p-1 text-slate-400 hover:text-white">
													{revealedFields["nin"] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
												</button>
												<button
													onClick={() => handleCopy(item.nin || item.pin || "", "NIN")}
													className="p-1 text-slate-400 hover:text-emerald-400"
													title="Copy NIN"
												>
													{copiedField === "NIN" ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
												</button>
											</div>
										</div>
									</div>
								)
							)}
						</div>
					</div>
				)}

				{/* 3. 2FA AUTHENTICATOR ("THE KEYMASTER") */}
				{item.type === "totp" && (
					<div className="space-y-6">
						<div className="p-6 bg-[var(--surface)] border border-zinc-800 rounded-2xl flex flex-col items-center justify-center text-center space-y-4">
							<span className="text-xs font-mono text-slate-400 uppercase tracking-widest">
								{item.issuer} • {item.accountName}
							</span>

							{/* Large Split 6-digit Code */}
							<div className="text-4xl font-mono font-bold tracking-widest text-emerald-400 tnum select-all">
								{totpStatus.formattedCode}
							</div>

							{/* Progress ring countdown */}
							<div className="flex items-center gap-3 pt-2">
								<div className="relative w-8 h-8 flex items-center justify-center">
									<svg className="w-full h-full -rotate-90">
										<circle
											cx="16"
											cy="16"
											r="13"
											stroke="currentColor"
											strokeWidth="3"
											className="text-slate-800"
											fill="transparent"
										/>
										<circle
											cx="16"
											cy="16"
											r="13"
											stroke="currentColor"
											strokeWidth="3"
											className={totpStatus.remainingSeconds <= 5 ? "text-red-500" : "text-emerald-400"}
											strokeDasharray={81.6}
											strokeDashoffset={81.6 - (81.6 * totpStatus.progressPercent) / 100}
											fill="transparent"
											strokeLinecap="round"
										/>
									</svg>
								</div>
								<span className="text-xs font-mono text-slate-400 tnum">
									Refreshes in <strong className="text-white">{totpStatus.remainingSeconds}s</strong>
								</span>
							</div>

							<button
								onClick={() => handleCopy(totpStatus.code, "2FA Code")}
								className="mt-2 px-6 py-2 bg-emerald-500 hover:bg-emerald-400 text-[#003824] font-bold rounded-lg text-xs transition-all shadow-lg flex items-center gap-2"
							>
								<Copy className="w-4 h-4" />
								<span>Copy 6-Digit Code</span>
							</button>
						</div>

						{/* Secret Key Raw View */}
						<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
							<label className="text-[11px] font-medium text-slate-400 uppercase tracking-wider font-mono">
								Base32 Secret Key
							</label>
							<div className="flex items-center justify-between">
								<span className="font-mono text-xs text-slate-300 select-all">
									{revealedFields["totpSecret"] ? item.secret : "••••••••••••••••••••"}
								</span>
								<div className="flex items-center gap-1">
									<button onClick={() => toggleReveal("totpSecret")} className="p-1 text-slate-400 hover:text-white">
										{revealedFields["totpSecret"] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
									</button>
									<button
										onClick={() => handleCopy(item.secret, "TOTP Secret")}
										className="p-1 text-slate-400 hover:text-emerald-400"
									>
										<Copy className="w-4 h-4" />
									</button>
								</div>
							</div>
						</div>
					</div>
				)}

				{/* 4. .ENV ENVIRONMENT FILE TYPE */}
				{item.type === "env" && (
					<div className="p-5 bg-[#131315] border border-slate-800/80 rounded-2xl space-y-4 shadow-xl">
						<div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
							<div className="flex items-center gap-3">
								<span
									className={`px-2.5 py-1 rounded text-xs font-mono font-bold uppercase border ${
										item.environment === "Production"
											? "bg-emerald-950/60 text-emerald-300 border-emerald-800/60"
											: item.environment === "Staging"
											? "bg-amber-950/60 text-amber-300 border-amber-800/60"
											: "bg-sky-950/60 text-sky-300 border-sky-800/60"
									}`}
								>
									{item.environment || "Development"}
								</span>
								<span className="text-xs font-semibold text-white font-mono">
									Project: <strong className="text-emerald-400">{item.project || "Default Project"}</strong>
								</span>
							</div>

							<div className="flex items-center gap-2">
								<button
									onClick={() => {
										const blob = new Blob([item.content], { type: "text/plain;charset=utf-8" });
										const downloadUrl = URL.createObjectURL(blob);
										const a = document.createElement("a");
										a.href = downloadUrl;
										a.download = `${(item.project || item.title).toLowerCase().replace(/[^a-z0-9_-]/g, "_")}.env`;
										document.body.appendChild(a);
										a.click();
										document.body.removeChild(a);
										URL.revokeObjectURL(downloadUrl);
									}}
									className="px-3 py-1.5 bg-[#1c1b1d] hover:bg-slate-800 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors"
									title="Download .env File"
								>
									<Download className="w-3.5 h-3.5 text-sky-400" />
									<span>Export .env</span>
								</button>
								<button
									onClick={() => handleCopy(item.content, "Full .env File")}
									className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-[#003824] font-bold rounded-lg text-xs flex items-center gap-1.5 transition-colors shadow-md"
								>
									{copiedField === "Full .env File" ? (
										<Check className="w-3.5 h-3.5" />
									) : (
										<Copy className="w-3.5 h-3.5" />
									)}
									<span>{copiedField === "Full .env File" ? "Copied All!" : "Copy Entire .env"}</span>
								</button>
							</div>
						</div>

						{/* Code Viewer with Line Numbers */}
						<div className="bg-[#09090b] rounded-xl border border-slate-800/80 divide-y divide-slate-800/40 overflow-hidden font-mono text-xs">
							{item.content.split("\n").map((line, idx) => {
								const lineLabel = `Line ${idx + 1}`;
								const isCopied = copiedField === lineLabel;
								const trimmed = line.trim();
								const isComment = trimmed.startsWith("#");
								const isKeyVal = trimmed.includes("=");

								return (
									<div
										key={idx}
										className="group flex items-center justify-between px-3.5 py-1.5 hover:bg-[#131315]/80 transition-colors gap-3"
									>
										<div className="flex items-start gap-3 min-w-0 flex-1">
											<span className="text-[10px] text-slate-600 select-none w-6 text-right shrink-0 pt-0.5 font-mono">
												{idx + 1}
											</span>
											<span
												className={`whitespace-pre-wrap break-all select-all ${
													isComment
														? "text-slate-500 italic"
														: isKeyVal
														? "text-emerald-300"
														: "text-slate-200"
												}`}
											>
												{line || "\u00A0"}
											</span>
										</div>
										{trimmed.length > 0 && !isComment && (
											<button
												onClick={() => handleCopy(line, lineLabel)}
												className="opacity-70 group-hover:opacity-100 p-1 rounded hover:bg-[#1c1b1d] text-slate-400 hover:text-emerald-400 transition-all shrink-0"
												title={`Copy line ${idx + 1}`}
											>
												{isCopied ? (
													<Check className="w-3.5 h-3.5 text-emerald-400" />
												) : (
													<Copy className="w-3.5 h-3.5" />
												)}
											</button>
										)}
									</div>
								);
							})}
						</div>
					</div>
				)}

				{/* 5. PERSONAL INFO PROFILE */}
				{item.type === "personal_info" && (
					<div className="space-y-4">
						<div className="grid grid-cols-2 gap-4">
							<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
								<label className="text-[11px] text-slate-400 font-mono uppercase">First Name</label>
								<div className="flex justify-between items-center text-sm font-semibold text-white">
									<span>{item.firstName || "—"}</span>
									{item.firstName && (
										<button onClick={() => handleCopy(item.firstName || "", "First Name")} className="p-1 text-slate-400 hover:text-emerald-400">
											<Copy className="w-4 h-4" />
										</button>
									)}
								</div>
							</div>

							<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
								<label className="text-[11px] text-slate-400 font-mono uppercase">Last Name</label>
								<div className="flex justify-between items-center text-sm font-semibold text-white">
									<span>{item.lastName || "—"}</span>
									{item.lastName && (
										<button onClick={() => handleCopy(item.lastName || "", "Last Name")} className="p-1 text-slate-400 hover:text-emerald-400">
											<Copy className="w-4 h-4" />
										</button>
									)}
								</div>
							</div>
						</div>

						{/* Arabic Names (if present) */}
						{(item.firstNameArabic || item.lastNameArabic || item.fullNameArabic) && (
							<div className="grid grid-cols-2 gap-4">
								<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
									<div className="flex justify-between items-center">
										<label className="text-[11px] text-slate-400 font-mono uppercase">First Name (Arabic)</label>
										<span className="text-slate-500 text-[10px]" dir="rtl">الاسم بالعربية</span>
									</div>
									<div className="flex justify-between items-center text-sm font-semibold text-white">
										<span className="font-sans" dir="rtl">{item.firstNameArabic || "—"}</span>
										{item.firstNameArabic && (
											<button onClick={() => handleCopy(item.firstNameArabic || "", "First Name (Arabic)")} className="p-1 text-slate-400 hover:text-emerald-400">
												<Copy className="w-4 h-4" />
											</button>
										)}
									</div>
								</div>

								<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
									<div className="flex justify-between items-center">
										<label className="text-[11px] text-slate-400 font-mono uppercase">Last Name (Arabic)</label>
										<span className="text-slate-500 text-[10px]" dir="rtl">اللقب بالعربية</span>
									</div>
									<div className="flex justify-between items-center text-sm font-semibold text-white">
										<span className="font-sans" dir="rtl">{item.lastNameArabic || "—"}</span>
										{item.lastNameArabic && (
											<button onClick={() => handleCopy(item.lastNameArabic || "", "Last Name (Arabic)")} className="p-1 text-slate-400 hover:text-emerald-400">
												<Copy className="w-4 h-4" />
											</button>
										)}
									</div>
								</div>
							</div>
						)}

						<div className="grid grid-cols-2 gap-4">
							<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
								<label className="text-[11px] text-slate-400 font-mono uppercase">Full Name</label>
								<div className="flex justify-between items-center text-sm font-semibold text-white">
									<span>{item.fullName || "—"}</span>
									{item.fullName && (
										<button onClick={() => handleCopy(item.fullName, "Full Name")} className="p-1 text-slate-400 hover:text-emerald-400">
											<Copy className="w-4 h-4" />
										</button>
									)}
								</div>
							</div>

							<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
								<div className="flex justify-between items-center">
									<label className="text-[11px] text-slate-400 font-mono uppercase">National ID / NIN</label>
									{(item.nin || (item.nationalId && /^\d{18}$/.test(item.nationalId))) && (
										<span className="text-emerald-400 font-mono text-[10px] px-1.5 py-0.5 bg-emerald-950/40 border border-emerald-800/50 rounded">
											18 digits
										</span>
									)}
								</div>
								<div className="flex justify-between items-center text-sm font-semibold text-white">
									<span className="font-mono tracking-wider">{item.nin || item.nationalId || "—"}</span>
									{(item.nin || item.nationalId) && (
										<button onClick={() => handleCopy(item.nin || item.nationalId || "", "National ID / NIN")} className="p-1 text-slate-400 hover:text-emerald-400">
											<Copy className="w-4 h-4" />
										</button>
									)}
								</div>
							</div>
						</div>

						<div className="grid grid-cols-3 gap-4">
							<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
								<label className="text-[11px] text-slate-400 font-mono uppercase">Birth Date</label>
								<div className="flex justify-between items-center text-xs font-semibold text-white font-mono">
									<span>{item.birthDate || "—"}</span>
									{item.birthDate && (
										<button onClick={() => handleCopy(item.birthDate || "", "Birth Date")} className="p-1 text-slate-400 hover:text-emerald-400">
											<Copy className="w-3.5 h-3.5" />
										</button>
									)}
								</div>
							</div>

							<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
								<label className="text-[11px] text-slate-400 font-mono uppercase">Gender</label>
								<div className="flex justify-between items-center text-xs font-semibold text-white font-mono">
									<span>{item.gender || "—"}</span>
								</div>
							</div>

							<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
								<label className="text-[11px] text-slate-400 font-mono uppercase">Age</label>
								<div className="flex justify-between items-center text-xs font-semibold text-white font-mono">
									<span>{item.age ? String(item.age) : "—"}</span>
								</div>
							</div>
						</div>

						<div className="grid grid-cols-2 gap-4">
							<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
								<label className="text-[11px] text-slate-400 font-mono uppercase">Primary Phone Number</label>
								<div className="flex justify-between items-center text-sm font-semibold text-white">
									<span>{item.phone || "—"}</span>
									{item.phone && (
										<button onClick={() => handleCopy(item.phone || "", "Phone")} className="p-1 text-slate-400 hover:text-emerald-400">
											<Copy className="w-4 h-4" />
										</button>
									)}
								</div>
							</div>

							<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
								<label className="text-[11px] text-slate-400 font-mono uppercase">Primary Email Address</label>
								<div className="flex justify-between items-center text-sm font-semibold text-white">
									<span className="truncate">{item.email || "—"}</span>
									{item.email && (
										<button onClick={() => handleCopy(item.email || "", "Email")} className="p-1 text-slate-400 hover:text-emerald-400">
											<Copy className="w-4 h-4" />
										</button>
									)}
								</div>
							</div>
						</div>

						{/* Display Extra Phone Numbers if present */}
						{item.extraPhones && item.extraPhones.length > 0 && (
							<div className="space-y-2 pt-1">
								<span className="text-[11px] text-slate-400 font-mono uppercase block">Additional Phone Numbers</span>
								<div className="grid grid-cols-2 gap-3">
									{item.extraPhones.map((entry, idx) => (
										<div key={idx} className="p-3 bg-[#131315] border border-slate-800/80 rounded-xl flex items-center justify-between">
											<div>
												<span className="text-[10px] text-slate-500 font-mono uppercase block">{entry.label || `Phone ${idx + 2}`}</span>
												<span className="text-xs font-mono font-semibold text-white">{entry.phone}</span>
											</div>
											<button onClick={() => handleCopy(entry.phone, entry.label || "Extra Phone")} className="p-1 text-slate-400 hover:text-emerald-400">
												<Copy className="w-3.5 h-3.5" />
											</button>
										</div>
									))}
								</div>
							</div>
						)}

						{/* Display Extra Email Addresses if present */}
						{item.extraEmails && item.extraEmails.length > 0 && (
							<div className="space-y-2 pt-1">
								<span className="text-[11px] text-slate-400 font-mono uppercase block">Additional Email Addresses</span>
								<div className="grid grid-cols-2 gap-3">
									{item.extraEmails.map((entry, idx) => (
										<div key={idx} className="p-3 bg-[#131315] border border-slate-800/80 rounded-xl flex items-center justify-between">
											<div>
												<span className="text-[10px] text-slate-500 font-mono uppercase block">{entry.label || `Email ${idx + 2}`}</span>
												<span className="text-xs font-mono font-semibold text-white truncate max-w-[140px] block">{entry.email}</span>
											</div>
											<button onClick={() => handleCopy(entry.email, entry.label || "Extra Email")} className="p-1 text-slate-400 hover:text-emerald-400">
												<Copy className="w-3.5 h-3.5" />
											</button>
										</div>
									))}
								</div>
							</div>
						)}

						<div className="p-4 bg-[#131315] border border-slate-800/80 rounded-xl space-y-1">
							<label className="text-[11px] text-slate-400 font-mono uppercase">Full Address</label>
							<div className="flex justify-between items-center text-sm font-semibold text-white">
								<span>
									{[item.addressLine1, item.addressLine2, item.city, item.stateProvince, item.postalCode, item.country].filter(Boolean).join(", ") || "—"}
								</span>
								{item.addressLine1 && (
									<button
										onClick={() =>
											handleCopy(
												[item.addressLine1, item.addressLine2, item.city, item.stateProvince, item.postalCode, item.country].filter(Boolean).join(", "),
												"Address"
											)
										}
										className="p-1 text-slate-400 hover:text-emerald-400"
									>
										<Copy className="w-4 h-4" />
									</button>
								)}
							</div>
						</div>
					</div>
				)}

				{/* 5. SECURE NOTE TYPE */}
				{item.type === "note" && (
					<div className="p-5 bg-[#131315] border border-slate-800/80 rounded-2xl space-y-4">
						<div className="flex justify-between items-center pb-2 border-b border-slate-800">
							<div className="flex items-center gap-2">
								<span className="text-xs font-mono text-slate-400 uppercase font-semibold">Encrypted Content</span>
								<span className="text-[10px] font-mono px-2 py-0.5 bg-[#1c1b1d] text-slate-500 rounded border border-slate-800">
									{item.content.split("\n").length} {item.content.split("\n").length === 1 ? "line" : "lines"}
								</span>
							</div>
							<button
								onClick={() => handleCopy(item.content, "Full Note")}
								className="px-3 py-1 bg-[#1c1b1d] hover:bg-slate-800 text-slate-300 border border-slate-700 rounded text-xs flex items-center gap-1.5 transition-colors"
							>
								{copiedField === "Full Note" ? (
									<Check className="w-3.5 h-3.5 text-emerald-400" />
								) : (
									<Copy className="w-3.5 h-3.5 text-emerald-400" />
								)}
								<span>{copiedField === "Full Note" ? "Copied All!" : "Copy Full Note"}</span>
							</button>
						</div>

						{/* Line by line display with individual copy buttons */}
						<div className="bg-[#09090b] rounded-xl border border-slate-800/80 divide-y divide-slate-800/40 overflow-hidden">
							{item.content.split("\n").map((line, idx) => {
								const lineLabel = `Line ${idx + 1}`;
								const isCopied = copiedField === lineLabel;
								const trimmed = line.trim();

								return (
									<div
										key={idx}
										className="group flex items-center justify-between px-3.5 py-2 hover:bg-[#131315]/80 transition-colors gap-3"
									>
										<div className="flex items-start gap-3 min-w-0 flex-1">
											<span className="text-[10px] font-mono text-slate-600 select-none w-6 text-right shrink-0 pt-0.5">
												{idx + 1}
											</span>
											<span className="font-mono text-xs text-slate-200 whitespace-pre-wrap break-all leading-relaxed select-all">
												{line || "\u00A0"}
											</span>
										</div>
										{trimmed.length > 0 && (
											<button
												onClick={() => handleCopy(line, lineLabel)}
												className="opacity-70 group-hover:opacity-100 p-1.5 rounded hover:bg-[#1c1b1d] text-slate-400 hover:text-emerald-400 transition-all shrink-0"
												title={`Copy line ${idx + 1}`}
											>
												{isCopied ? (
													<Check className="w-3.5 h-3.5 text-emerald-400" />
												) : (
													<Copy className="w-3.5 h-3.5" />
												)}
											</button>
										)}
									</div>
								);
							})}
						</div>
					</div>
				)}

				{/* Custom Fields */}
				{item.customFields && item.customFields.length > 0 && (
					<div className="space-y-2">
						<span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider block">
							Custom Fields
						</span>
						<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
							{item.customFields.map((field) => {
								const revealKey = `cf-${field.id}`;
								const isHidden = Boolean(field.hidden) && !revealedFields[revealKey];
								return (
									<div key={field.id} className="p-3.5 bg-[var(--surface)] border border-zinc-800 rounded-xl space-y-1">
										<span className="text-[10px] font-mono text-zinc-500 uppercase block">{field.label}</span>
										<div className="flex items-center justify-between gap-2">
											<span className="text-xs font-mono text-white truncate select-all">
												{isHidden ? "••••••••••••" : field.value || "—"}
											</span>
											<div className="flex items-center gap-1 shrink-0">
												{field.hidden && (
													<button
														type="button"
														onClick={() => toggleReveal(revealKey)}
														aria-label={`Toggle ${field.label} visibility`}
														className="p-1 text-zinc-400 hover:text-white"
													>
														{isHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
													</button>
												)}
												{field.value && (
													<button
														type="button"
														onClick={() => handleCopy(field.value, field.label)}
														aria-label={`Copy ${field.label}`}
														className="p-1 text-zinc-400 hover:text-emerald-400"
													>
														{copiedField === field.label ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
													</button>
												)}
											</div>
										</div>
									</div>
								);
							})}
						</div>
					</div>
				)}

				{/* Recovery Codes Checklist */}
				{item.recoveryCodes && item.recoveryCodes.length > 0 && (
					<div className="p-4 bg-[var(--surface)] border border-zinc-800 rounded-xl space-y-3">
						<div className="flex items-center justify-between">
							<span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
								<KeyRound className="w-3.5 h-3.5 text-emerald-400" />
								Recovery Codes ({item.recoveryCodes.filter((c) => !c.used).length}/{item.recoveryCodes.length} unused)
							</span>
						</div>
						<div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
							{item.recoveryCodes.map((entry, idx) => (
								<div
									key={`${entry.code}-${idx}`}
									className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--background)] border border-zinc-800 text-xs font-mono"
								>
									<button
										type="button"
										onClick={() => {
											if (!onUpdateItem || !item.recoveryCodes) return;
											const nextCodes = item.recoveryCodes.map((c, i) =>
												i === idx ? { ...c, used: !c.used } : c
											);
											onUpdateItem({ ...item, recoveryCodes: nextCodes });
										}}
										className="flex items-center gap-2 min-w-0 text-left"
										title={entry.used ? "Mark as unused" : "Mark as used"}
									>
										{entry.used ? (
											<CheckSquare className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
										) : (
											<Square className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
										)}
										<span className={`truncate ${entry.used ? "line-through text-zinc-500" : "text-zinc-200"}`}>
											{entry.code}
										</span>
									</button>
									<button
										type="button"
										onClick={() => handleCopy(entry.code, `Recovery Code #${idx + 1}`)}
										aria-label={`Copy recovery code ${idx + 1}`}
										className="p-1 text-zinc-400 hover:text-emerald-400 shrink-0"
									>
										<Copy className="w-3.5 h-3.5" />
									</button>
								</div>
							))}
						</div>
					</div>
				)}

				{item.notes && (
					<div className="p-4 bg-[var(--surface)] border border-zinc-800 rounded-xl space-y-1">
						<span className="text-[11px] font-mono text-zinc-400 uppercase">Additional Notes</span>
						<p className="text-xs text-zinc-300 leading-relaxed max-w-prose">{item.notes}</p>
					</div>
				)}

				{item.tags.length > 0 && (
					<div className="flex flex-wrap items-center gap-2 pt-2">
						<span className="text-[11px] font-mono text-zinc-500 uppercase">Tags:</span>
						{item.tags.map((tag) => (
							<span
								key={tag}
								className="px-2 py-0.5 bg-[var(--elevated)] border border-zinc-800 rounded text-[11px] font-mono text-zinc-400"
							>
								#{tag}
							</span>
						))}
					</div>
				)}
			</div>
		</div>
	);
};
