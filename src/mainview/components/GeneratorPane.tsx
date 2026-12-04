import React, { useState, useEffect, useCallback } from "react";
import { X, Copy, RefreshCw, Check, Zap, History } from "lucide-react";
import {
	evaluatePasswordStrength,
	generatePassphrase,
	generatePassword,
} from "../../bun/crypto/vaultCrypto";

interface GeneratorPaneProps {
	isOpen: boolean;
	onClose: () => void;
	onCopySecret: (text: string, label?: string) => void;
}

type GeneratorMode = "password" | "passphrase";

export const GeneratorPane: React.FC<GeneratorPaneProps> = ({
	isOpen,
	onClose,
	onCopySecret,
}) => {
	const [mode, setMode] = useState<GeneratorMode>("password");
	const [length, setLength] = useState(20);
	const [uppercase, setUppercase] = useState(true);
	const [lowercase, setLowercase] = useState(true);
	const [numbers, setNumbers] = useState(true);
	const [symbols, setSymbols] = useState(true);
	const [excludeAmbiguous, setExcludeAmbiguous] = useState(false);

	const [wordCount, setWordCount] = useState(5);
	const [separator, setSeparator] = useState("-");
	const [capitalizeWords, setCapitalizeWords] = useState(true);
	const [includeNumber, setIncludeNumber] = useState(true);

	const [generatedValue, setGeneratedValue] = useState("");
	const [history, setHistory] = useState<string[]>([]);
	const [showHistory, setShowHistory] = useState(false);
	const [copied, setCopied] = useState(false);

	const handleGenerate = useCallback(() => {
		const next =
			mode === "password"
				? generatePassword({
						length,
						uppercase,
						lowercase,
						numbers,
						symbols,
						excludeAmbiguous,
				  })
				: generatePassphrase({
						wordCount,
						separator,
						capitalize: capitalizeWords,
						includeNumber,
				  });

		setGeneratedValue((prev) => {
			if (prev && prev !== next) {
				setHistory((h) => [prev, ...h.filter((entry) => entry !== prev)].slice(0, 10));
			}
			return next;
		});
	}, [
		mode,
		length,
		uppercase,
		lowercase,
		numbers,
		symbols,
		excludeAmbiguous,
		wordCount,
		separator,
		capitalizeWords,
		includeNumber,
	]);

	useEffect(() => {
		if (isOpen) {
			handleGenerate();
		}
	}, [isOpen, handleGenerate]);

	useEffect(() => {
		if (!isOpen) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isOpen, onClose]);

	if (!isOpen) return null;

	const strength = evaluatePasswordStrength(generatedValue);

	const handleCopy = (val = generatedValue) => {
		if (!val) return;
		onCopySecret(val, mode === "passphrase" ? "Passphrase" : "Password");
		if (val === generatedValue) {
			setCopied(true);
			setTimeout(() => setCopied(false), 2000);
		}
	};

	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="generator-modal-title"
			onClick={(e) => {
				if (e.target === e.currentTarget) onClose();
			}}
			className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 animate-fade-in select-none"
		>
			<div className="w-full max-w-lg bg-[var(--surface)] border border-zinc-800 rounded-xl flex flex-col shadow-2xl overflow-hidden text-zinc-200 max-h-[90vh]">
				<div className="px-5 py-3.5 border-b border-zinc-800 flex items-center justify-between bg-[#101012]">
					<div className="flex items-center gap-2.5">
						<div className="w-6 h-6 rounded-md bg-emerald-500/15 text-emerald-400 flex items-center justify-center border border-emerald-500/30">
							<Zap className="w-3.5 h-3.5" />
						</div>
						<h2 id="generator-modal-title" className="text-xs font-bold text-white tracking-wider uppercase font-mono">
							Password Generator
						</h2>
					</div>

					<div className="flex items-center gap-1.5">
						<button
							type="button"
							onClick={() => setShowHistory((v) => !v)}
							aria-label="Toggle generator history"
							title="Recent history"
							className={`p-1.5 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
								showHistory ? "bg-zinc-800 text-emerald-400" : "text-zinc-400 hover:text-white hover:bg-[var(--elevated)]"
							}`}
						>
							<History className="w-4 h-4" />
						</button>
						<button
							type="button"
							onClick={onClose}
							aria-label="Close generator"
							className="p-1.5 rounded-md text-zinc-400 hover:text-white hover:bg-[var(--elevated)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
						>
							<X className="w-4 h-4" />
						</button>
					</div>
				</div>

				<div className="p-5 space-y-5 overflow-y-auto">
					<div className="grid grid-cols-2 gap-1 p-1 bg-[var(--background)] border border-zinc-800 rounded-lg text-xs font-mono">
						<button
							type="button"
							onClick={() => setMode("password")}
							className={`py-1.5 rounded-md font-semibold transition-colors ${
								mode === "password" ? "bg-[var(--elevated)] text-white" : "text-zinc-400 hover:text-zinc-200"
							}`}
						>
							Password
						</button>
						<button
							type="button"
							onClick={() => setMode("passphrase")}
							className={`py-1.5 rounded-md font-semibold transition-colors ${
								mode === "passphrase" ? "bg-[var(--elevated)] text-white" : "text-zinc-400 hover:text-zinc-200"
							}`}
						>
							Passphrase
						</button>
					</div>

					<div className="space-y-2">
						<div className="p-4 bg-[var(--background)] border border-zinc-800 rounded-lg relative flex items-center justify-between">
							<span className="font-mono text-base text-emerald-400 font-bold tracking-wide select-all break-all pr-16 leading-relaxed tnum">
								{generatedValue}
							</span>

							<div className="flex items-center gap-1 absolute right-2.5 top-2.5">
								<button
									type="button"
									onClick={handleGenerate}
									aria-label="Regenerate"
									className="p-1.5 rounded-md hover:bg-[var(--elevated)] text-zinc-400 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
									title="Regenerate"
								>
									<RefreshCw className="w-3.5 h-3.5" />
								</button>
								<button
									type="button"
									onClick={() => handleCopy()}
									aria-label="Copy generated secret"
									className="p-1.5 rounded-md hover:bg-[var(--elevated)] text-zinc-400 hover:text-emerald-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
									title="Copy"
								>
									{copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
								</button>
							</div>
						</div>

						<div className="space-y-1">
							<div className="flex justify-between text-[11px] font-mono">
								<span className="text-zinc-500 tnum">{strength.bits} bits entropy</span>
								<span className={`font-semibold ${strength.color}`}>{strength.label}</span>
							</div>
							<div className="grid grid-cols-4 gap-1 h-1.5">
								{[1, 2, 3, 4].map((seg) => (
									<div
										key={seg}
										className={`h-full rounded-full transition-colors ${
											seg <= strength.level ? strength.bg : "bg-zinc-800"
										}`}
									/>
								))}
							</div>
						</div>
					</div>

					{mode === "password" ? (
						<div className="space-y-4">
							<div className="space-y-2">
								<div className="flex justify-between items-center text-xs">
									<span className="text-zinc-400 font-mono text-[11px] uppercase tracking-wider">Length</span>
									<div className="flex items-center gap-2">
										<div className="flex items-center gap-1 bg-[var(--background)] p-0.5 rounded border border-zinc-800 text-[10px] font-mono">
											{[16, 20, 24, 32].map((len) => (
												<button
													key={len}
													type="button"
													onClick={() => setLength(len)}
													className={`px-1.5 py-0.5 rounded transition-colors ${
														length === len ? "bg-[var(--elevated)] text-emerald-400 font-bold" : "text-zinc-400 hover:text-zinc-200"
													}`}
												>
													{len}
												</button>
											))}
										</div>
										<span className="font-mono text-emerald-400 font-bold text-xs tnum w-12 text-right">{length} ch</span>
									</div>
								</div>
								<input
									type="range"
									aria-label="Password length"
									min={8}
									max={64}
									value={length}
									onChange={(e) => setLength(Number(e.target.value))}
									className="w-full h-1.5 bg-[var(--background)] border border-zinc-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
								/>
							</div>

							<div className="space-y-2">
								<span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider block">
									Characters
								</span>
								<div className="grid grid-cols-2 gap-2">
									{[
										{ label: "Uppercase (A-Z)", active: uppercase, toggle: () => setUppercase((v) => !v) },
										{ label: "Lowercase (a-z)", active: lowercase, toggle: () => setLowercase((v) => !v) },
										{ label: "Numbers (0-9)", active: numbers, toggle: () => setNumbers((v) => !v) },
										{ label: "Symbols (!@#$)", active: symbols, toggle: () => setSymbols((v) => !v) },
									].map((opt) => (
										<button
											key={opt.label}
											type="button"
											onClick={opt.toggle}
											className={`flex items-center justify-between p-2.5 rounded-lg border text-xs transition-colors ${
												opt.active
													? "bg-[var(--elevated)] border-emerald-500/50 text-white"
													: "bg-[var(--background)] border-zinc-800 text-zinc-400 hover:border-zinc-700"
											}`}
										>
											<span className="font-mono text-xs">{opt.label}</span>
											<span className={`w-2 h-2 rounded-full ${opt.active ? "bg-emerald-400" : "bg-zinc-700"}`} />
										</button>
									))}
								</div>
								<button
									type="button"
									onClick={() => setExcludeAmbiguous((v) => !v)}
									className={`w-full flex items-center justify-between p-2.5 rounded-lg border text-xs transition-colors ${
										excludeAmbiguous
											? "bg-[var(--elevated)] border-emerald-500/50 text-white"
											: "bg-[var(--background)] border-zinc-800 text-zinc-400 hover:border-zinc-700"
									}`}
								>
									<span className="font-mono text-xs">Exclude ambiguous (0, O, 1, l, I)</span>
									<span className={`w-2 h-2 rounded-full ${excludeAmbiguous ? "bg-emerald-400" : "bg-zinc-700"}`} />
								</button>
							</div>
						</div>
					) : (
						<div className="space-y-4">
							<div className="space-y-2">
								<div className="flex justify-between items-center text-xs">
									<span className="text-zinc-400 font-mono text-[11px] uppercase tracking-wider">Words</span>
									<span className="font-mono text-emerald-400 font-bold text-xs tnum">{wordCount} words</span>
								</div>
								<input
									type="range"
									aria-label="Passphrase word count"
									min={3}
									max={8}
									value={wordCount}
									onChange={(e) => setWordCount(Number(e.target.value))}
									className="w-full h-1.5 bg-[var(--background)] border border-zinc-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
								/>
							</div>

							<div className="space-y-2">
								<span className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider block">Separator</span>
								<div className="grid grid-cols-4 gap-2 text-xs font-mono">
									{[
										{ label: "Hyphen (-)", value: "-" },
										{ label: "Dot (.)", value: "." },
										{ label: "Underscore (_)", value: "_" },
										{ label: "Space", value: " " },
									].map((sep) => (
										<button
											key={sep.label}
											type="button"
											onClick={() => setSeparator(sep.value)}
											className={`py-2 px-2 rounded-lg border text-center transition-colors ${
												separator === sep.value
													? "bg-[var(--elevated)] border-emerald-500/50 text-emerald-400 font-bold"
													: "bg-[var(--background)] border-zinc-800 text-zinc-400 hover:text-zinc-200"
											}`}
										>
											{sep.label.split(" ")[0]}
										</button>
									))}
								</div>
							</div>

							<div className="grid grid-cols-2 gap-2">
								<button
									type="button"
									onClick={() => setCapitalizeWords((v) => !v)}
									className={`flex items-center justify-between p-2.5 rounded-lg border text-xs transition-colors ${
										capitalizeWords
											? "bg-[var(--elevated)] border-emerald-500/50 text-white"
											: "bg-[var(--background)] border-zinc-800 text-zinc-400"
									}`}
								>
									<span className="font-mono">Capitalize</span>
									<span className={`w-2 h-2 rounded-full ${capitalizeWords ? "bg-emerald-400" : "bg-zinc-700"}`} />
								</button>
								<button
									type="button"
									onClick={() => setIncludeNumber((v) => !v)}
									className={`flex items-center justify-between p-2.5 rounded-lg border text-xs transition-colors ${
										includeNumber
											? "bg-[var(--elevated)] border-emerald-500/50 text-white"
											: "bg-[var(--background)] border-zinc-800 text-zinc-400"
									}`}
								>
									<span className="font-mono">Include number</span>
									<span className={`w-2 h-2 rounded-full ${includeNumber ? "bg-emerald-400" : "bg-zinc-700"}`} />
								</button>
							</div>
						</div>
					)}

					{showHistory && (
						<div className="p-3 bg-[var(--background)] border border-zinc-800 rounded-lg space-y-2">
							<div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
								<span>RECENT ({history.length})</span>
								{history.length > 0 && (
									<button
										type="button"
										onClick={() => setHistory([])}
										className="text-zinc-500 hover:text-red-400 transition-colors"
									>
										Clear
									</button>
								)}
							</div>
							{history.length === 0 ? (
								<p className="text-[11px] text-zinc-500">No recent passwords yet.</p>
							) : (
								<div className="space-y-1 max-h-32 overflow-y-auto">
									{history.map((entry, idx) => (
										<div key={`${entry}-${idx}`} className="flex items-center justify-between gap-2 text-xs font-mono py-1 border-b border-zinc-800/60 last:border-0">
											<span className="truncate text-zinc-300">{entry}</span>
											<button
												type="button"
												onClick={() => handleCopy(entry)}
												aria-label="Copy previous password"
												className="p-1 text-zinc-400 hover:text-emerald-400 shrink-0"
											>
												<Copy className="w-3 h-3" />
											</button>
										</div>
									))}
								</div>
							)}
						</div>
					)}

					<div className="pt-2 flex items-center gap-3">
						<button
							type="button"
							onClick={handleGenerate}
							className="flex-1 py-2 px-3 bg-[#18181b] hover:bg-zinc-800 active:scale-[0.98] text-zinc-200 border border-zinc-700 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
						>
							<RefreshCw className="w-3.5 h-3.5 text-zinc-400" />
							<span>Regenerate</span>
						</button>

						<button
							type="button"
							onClick={() => handleCopy()}
							className="flex-1 py-2 px-3 bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-[#003824] font-bold rounded-lg text-xs transition-all flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
						>
							{copied ? (
								<>
									<Check className="w-3.5 h-3.5" />
									<span>Copied</span>
								</>
							) : (
								<>
									<Copy className="w-3.5 h-3.5" />
									<span>Copy {mode === "passphrase" ? "Passphrase" : "Password"}</span>
								</>
							)}
						</button>
					</div>
				</div>
			</div>
		</div>
	);
};
