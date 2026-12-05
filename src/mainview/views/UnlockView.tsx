import React, { useState, useEffect } from "react";
import { SafeVaultLogo } from "../components/SafeVaultLogo";
import { KeyRound, Eye, EyeOff, ShieldCheck, AlertCircle, AlertTriangle, ArrowRight, Trash2, X } from "lucide-react";
import { evaluatePasswordStrength } from "../../bun/crypto/vaultCrypto";
import { vaultBackend } from "../../bun/vaultBackendApi";
import { useWindowVisibility } from "../hooks/useWindowVisibility";

interface UnlockViewProps {
	isConfigured: boolean;
	onUnlock: (password: string) => Promise<boolean>;
}

export const UnlockView: React.FC<UnlockViewProps> = ({ isConfigured, onUnlock }) => {
	const [password, setPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [showPassword, setShowPassword] = useState(false);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [errorMsg, setErrorMsg] = useState("");
	const [failedAttempts, setFailedAttempts] = useState(0);
	const [cooldown, setCooldown] = useState(() => vaultBackend.getLockoutRemainingSeconds());
	const [isShaking, setIsShaking] = useState(false);
	const [showWipeConfirmModal, setShowWipeConfirmModal] = useState(false);
	const [resetPhrase, setResetPhrase] = useState("");

	const strength = evaluatePasswordStrength(password);
	const { isVisible } = useWindowVisibility();

	useEffect(() => {
		if (cooldown <= 0 || !isVisible) return;
		const timer = setInterval(() => {
			setCooldown((prev) => {
				if (prev <= 1) {
					clearInterval(timer);
					return 0;
				}
				return prev - 1;
			});
		}, 1000);
		return () => clearInterval(timer);
	}, [cooldown, isVisible]);

	useEffect(() => {
		if (!showWipeConfirmModal) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				setShowWipeConfirmModal(false);
				setResetPhrase("");
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [showWipeConfirmModal]);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (cooldown > 0 || isSubmitting) return;

		setErrorMsg("");

		if (!isConfigured) {
			if (password.length < 10) {
				setErrorMsg("Password must be at least 10 characters.");
				triggerShake();
				return;
			}
			if (password !== confirmPassword) {
				setErrorMsg("Passwords do not match.");
				triggerShake();
				return;
			}
		}

		setIsSubmitting(true);
		try {
			const success = await onUnlock(password);
			if (!success) {
				handleFailedAttempt();
			}
		} catch (err: any) {
			handleFailedAttempt(err.message || "Incorrect password");
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleFailedAttempt = (msg = "Incorrect password") => {
		const newAttempts = failedAttempts + 1;
		setFailedAttempts(newAttempts);
		setErrorMsg(msg);
		triggerShake();

		const backendRemaining = vaultBackend.getLockoutRemainingSeconds();
		if (backendRemaining > 0) {
			setCooldown(backendRemaining);
			setErrorMsg(`Too many failed attempts. Try again in ${backendRemaining} seconds.`);
		} else if (newAttempts >= 3) {
			const penaltySeconds = Math.pow(2, newAttempts - 3) * 10;
			setCooldown(penaltySeconds);
			setErrorMsg(`Too many failed attempts. Try again in ${penaltySeconds} seconds.`);
		}
	};

	const triggerShake = () => {
		setIsShaking(true);
		setTimeout(() => setIsShaking(false), 350);
	};

	return (
		<div className="h-full w-full bg-[var(--background)] flex items-center justify-center p-6 text-[var(--foreground)] relative overflow-hidden flex-1">
			<div className="w-full max-w-md relative z-10">
				<div className="text-center mb-6 flex flex-col items-center">
					<div className="mb-3 select-none">
						<SafeVaultLogo className="w-20 h-20" alt="SafeVaultPro" />
					</div>

					<h1 className="text-2xl font-bold tracking-tight text-white mb-1 flex items-center gap-0.5 justify-center">
						<span>SafeVault</span>
						<span className="text-emerald-400">Pro</span>
					</h1>
					<p className="text-xs text-zinc-400 max-w-sm">
						{isConfigured
							? "Enter your master password to unlock"
							: "Create a master password to encrypt your local vault"}
					</p>
				</div>

				<div
					className={`bg-[var(--surface)] border rounded-xl p-6 shadow-2xl transition-colors ${
						isShaking ? "animate-shake border-red-500/80" : "border-zinc-800"
					}`}
				>
					<form onSubmit={handleSubmit} className="space-y-4">
						{errorMsg && (
							<div role="alert" className="p-3 bg-red-950/60 border border-red-800/80 rounded-lg flex items-center gap-2.5 text-red-200 text-xs font-medium">
								<AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
								<span>{errorMsg}</span>
							</div>
						)}

						{cooldown > 0 && (
							<div role="status" className="text-center py-2 text-amber-400 font-mono text-sm">
								Locked. Try again in <span className="font-bold text-lg tnum">{cooldown}s</span>
							</div>
						)}

						<div>
							<label htmlFor="master-password-input" className="block text-xs font-semibold text-zinc-300 mb-1.5">
								{isConfigured ? "Master Password" : "Create Master Password"}
							</label>
							<div className="relative">
								<div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-400">
									<KeyRound className="w-4 h-4" />
								</div>
								<input
									id="master-password-input"
									type={showPassword ? "text" : "password"}
									value={password}
									onChange={(e) => setPassword(e.target.value)}
									disabled={cooldown > 0 || isSubmitting}
									placeholder="••••••••••••••••"
									autoFocus
									className="w-full pl-9 pr-10 py-2.5 bg-[var(--background)] border border-zinc-800 rounded-lg text-white font-mono text-sm placeholder-zinc-600 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-colors disabled:opacity-50"
								/>
								<button
									type="button"
									onClick={() => setShowPassword(!showPassword)}
									aria-label={showPassword ? "Hide password" : "Show password"}
									className="absolute inset-y-0 right-0 pr-3 flex items-center text-zinc-400 hover:text-white transition-colors"
								>
									{showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
								</button>
							</div>
						</div>

						{!isConfigured && password.length > 0 && (
							<div className="space-y-1.5 pt-1">
								<div className="flex justify-between text-xs font-mono">
									<span className="text-zinc-400 tnum">{strength.bits} bits</span>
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
						)}

						{!isConfigured && (
							<div>
								<label htmlFor="confirm-master-password" className="block text-xs font-semibold text-zinc-300 mb-1.5">
									Confirm Password
								</label>
								<input
									id="confirm-master-password"
									type={showPassword ? "text" : "password"}
									value={confirmPassword}
									onChange={(e) => setConfirmPassword(e.target.value)}
									placeholder="••••••••••••••••"
									className="w-full px-3 py-2.5 bg-[var(--background)] border border-zinc-800 rounded-lg text-white font-mono text-sm placeholder-zinc-600 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-colors"
								/>
							</div>
						)}

						<button
							type="submit"
							disabled={cooldown > 0 || isSubmitting || !password}
							className="w-full mt-2 py-2.5 px-4 bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-[#003824] font-bold rounded-lg text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
						>
							{isSubmitting ? (
								<span className="flex items-center gap-2">
									<div className="w-4 h-4 border-2 border-[#003824] border-t-transparent rounded-full animate-spin" />
									Unlocking...
								</span>
							) : isConfigured ? (
								<>
									<span>Unlock</span>
									<ArrowRight className="w-4 h-4" />
								</>
							) : (
								<>
									<span>Create Vault</span>
									<ShieldCheck className="w-4 h-4" />
								</>
							)}
						</button>
					</form>

					{isConfigured && (
						<div className="mt-4 pt-3 border-t border-zinc-800/80 text-center">
							<button
								type="button"
								onClick={() => setShowWipeConfirmModal(true)}
								className="text-xs text-zinc-500 hover:text-red-400 transition-colors font-medium cursor-pointer"
							>
								Forgot master password? Reset vault
							</button>
						</div>
					)}
				</div>
			</div>

			{showWipeConfirmModal && (
				<div
					role="dialog"
					aria-modal="true"
					aria-labelledby="reset-vault-title"
					onClick={(e) => {
						if (e.target === e.currentTarget) {
							setShowWipeConfirmModal(false);
							setResetPhrase("");
						}
					}}
					className="fixed inset-0 z-[9999] bg-black/85 flex items-center justify-center p-4 animate-fade-in select-none"
				>
					<div className="bg-[var(--surface)] border border-red-900/60 rounded-xl w-full max-w-md shadow-2xl overflow-hidden text-zinc-200">
						<div className="p-4 border-b border-zinc-800 flex items-center justify-between bg-red-950/20">
							<div className="flex items-center gap-2.5 text-red-400">
								<AlertTriangle className="w-5 h-5 shrink-0" />
								<h3 id="reset-vault-title" className="text-sm font-bold text-white">Reset Vault</h3>
							</div>
							<button
								type="button"
								onClick={() => {
									setShowWipeConfirmModal(false);
									setResetPhrase("");
								}}
								aria-label="Close reset dialog"
								className="p-1 text-zinc-400 hover:text-white rounded-lg transition-colors"
							>
								<X className="w-4 h-4" />
							</button>
						</div>

						<div className="p-5 space-y-3 text-xs">
							<p className="text-zinc-300 leading-relaxed">
								This permanently deletes all saved credentials and keys stored on this device. This action cannot be undone.
							</p>
							<div>
								<label htmlFor="reset-phrase-input" className="block text-zinc-400 font-mono mb-1.5">
									Type <strong className="text-red-400">RESET</strong> to confirm
								</label>
								<input
									id="reset-phrase-input"
									type="text"
									value={resetPhrase}
									onChange={(e) => setResetPhrase(e.target.value)}
									placeholder="RESET"
									className="w-full px-3 py-2 bg-[var(--background)] border border-red-900/60 focus:border-red-500 rounded-lg text-red-300 font-mono text-xs focus:outline-none"
								/>
							</div>
						</div>

						<div className="p-4 bg-[var(--background)] border-t border-zinc-800 flex items-center justify-end gap-3">
							<button
								type="button"
								onClick={() => {
									setShowWipeConfirmModal(false);
									setResetPhrase("");
								}}
								className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-medium rounded-lg text-xs transition-colors"
							>
								Cancel
							</button>
							<button
								type="button"
								disabled={resetPhrase !== "RESET"}
								onClick={() => {
									localStorage.removeItem("safevault_encrypted_store");
									localStorage.removeItem("safevault_encrypted_store_backup");
									localStorage.removeItem("safevault_metadata");
									window.location.reload();
								}}
								className="px-4 py-2 bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white font-bold rounded-lg text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
							>
								<Trash2 className="w-3.5 h-3.5" />
								<span>Reset Vault</span>
							</button>
						</div>
					</div>
				</div>
			)}
		</div>
	);
};
