import React, { useState, useEffect } from "react";
import { X, Puzzle, FolderOpen, Copy, Check } from "lucide-react";
import { useWindowVisibility } from "../hooks/useWindowVisibility";
import { vaultBackend } from "../../bun/vaultBackendApi";
import { getBridgeAuthHeaders } from "../utils/bridgeToken";

interface ExtensionModalProps {
	isOpen: boolean;
	onClose: () => void;
}

export const ExtensionModal: React.FC<ExtensionModalProps> = ({ isOpen, onClose }) => {
	const [copiedPath, setCopiedPath] = useState(false);
	const [extPath, setExtPath] = useState<string>("");
	const [status, setStatus] = useState<{ connected: boolean; unlocked: boolean } | null>(null);
	const [isOpeningFolder, setIsOpeningFolder] = useState(false);
	const { isVisible } = useWindowVisibility();

	useEffect(() => {
		if (!isOpen) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isOpen, onClose]);

	useEffect(() => {
		if (!isOpen || !isVisible) return;
		checkBridgeStatus();
		const timer = setInterval(checkBridgeStatus, 3000);
		return () => clearInterval(timer);
	}, [isOpen, isVisible]);

	const checkBridgeStatus = async () => {
		try {
			const res = await fetch("http://localhost:48920/api/status", {
				headers: getBridgeAuthHeaders(),
			});
			if (res.ok) {
				const data = await res.json();
				setStatus({ connected: true, unlocked: Boolean(data.unlocked) });
				if (typeof data.extensionPath === "string" && data.extensionPath) {
					setExtPath(data.extensionPath);
				}
			} else {
				setStatus({ connected: false, unlocked: false });
			}
		} catch {
			setStatus({ connected: false, unlocked: false });
		}
	};

	const handleCopyPath = () => {
		if (!extPath) return;
		navigator.clipboard.writeText(extPath);
		setCopiedPath(true);
		setTimeout(() => setCopiedPath(false), 2000);
	};

	const handleOpenFolder = async () => {
		setIsOpeningFolder(true);
		try {
			await vaultBackend.openExtensionDirectory();
		} catch (e) {
			console.error("Failed to trigger open folder:", e);
		} finally {
			setTimeout(() => setIsOpeningFolder(false), 1000);
		}
	};

	if (!isOpen) return null;

	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="extension-modal-title"
			onClick={(e) => {
				if (e.target === e.currentTarget) onClose();
			}}
			className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 animate-fade-in"
		>
			<div className="relative w-full max-w-lg bg-[var(--surface)] border border-zinc-800 rounded-xl shadow-2xl overflow-hidden text-zinc-200">
				<div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between bg-[#18181b]">
					<div className="flex items-center gap-2.5">
						<div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
							<Puzzle className="w-4 h-4 text-emerald-400" />
						</div>
						<div>
							<h2 id="extension-modal-title" className="text-base font-bold text-white tracking-wide">
								Browser Extension Setup
							</h2>
							<p className="text-xs text-zinc-400">Chrome • Edge • Brave • Firefox</p>
						</div>
					</div>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close extension setup"
						className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 transition-colors"
					>
						<X className="w-4 h-4" />
					</button>
				</div>

				<div className="p-6 space-y-5 text-sm max-h-[75vh] overflow-y-auto">
					<div className="p-3.5 rounded-lg bg-[var(--background)] border border-zinc-800 flex items-center justify-between">
						<div className="flex items-center gap-2.5">
							<span
								className={`w-2.5 h-2.5 rounded-full ${
									status?.connected ? "bg-emerald-500" : "bg-amber-500"
								}`}
							/>
							<div>
								<div className="text-xs font-semibold text-white">
									{status?.connected ? "Connected (port 48920)" : "Connecting..."}
								</div>
								<div className="text-[11px] text-zinc-400">
									{status?.unlocked ? "Vault unlocked" : "Unlock vault to enable autofill"}
								</div>
							</div>
						</div>
						{status?.connected && (
							<span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
								READY
							</span>
						)}
					</div>

					{extPath && (
						<div className="px-3 py-2 rounded-lg bg-[var(--background)] border border-zinc-800 text-[11px] font-mono text-zinc-400 truncate" title={extPath}>
							{extPath}
						</div>
					)}

					<div className="grid grid-cols-2 gap-3">
						<button
							type="button"
							onClick={handleOpenFolder}
							disabled={isOpeningFolder}
							className="flex items-center justify-center gap-2 py-2.5 px-4 bg-emerald-500 hover:bg-emerald-400 text-[#003824] font-bold rounded-lg transition-colors text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
						>
							<FolderOpen className="w-4 h-4" />
							<span>{isOpeningFolder ? "Opening..." : "Open Folder"}</span>
						</button>

						<button
							type="button"
							onClick={handleCopyPath}
							disabled={!extPath}
							className="flex items-center justify-center gap-2 py-2.5 px-4 bg-[#18181b] hover:bg-[#222126] disabled:opacity-50 text-white font-medium border border-zinc-700 rounded-lg transition-colors text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
						>
							{copiedPath ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
							<span>{copiedPath ? "Copied" : "Copy Path"}</span>
						</button>
					</div>

					<div className="space-y-3 pt-1 border-t border-zinc-800">
						<h3 className="text-xs font-semibold text-zinc-300 uppercase tracking-wider font-mono">
							Setup Steps
						</h3>

						<ol className="space-y-2.5 text-xs text-zinc-300">
							<li className="flex items-start gap-2.5 bg-[#18181b] p-2.5 rounded-lg border border-zinc-800/80">
								<span className="w-5 h-5 rounded-full bg-zinc-800 text-emerald-400 font-bold font-mono text-[11px] flex items-center justify-center shrink-0">
									1
								</span>
								<div>
									Click <strong className="text-white">Open Folder</strong> above.
								</div>
							</li>

							<li className="flex items-start gap-2.5 bg-[#18181b] p-2.5 rounded-lg border border-zinc-800/80">
								<span className="w-5 h-5 rounded-full bg-zinc-800 text-emerald-400 font-bold font-mono text-[11px] flex items-center justify-center shrink-0">
									2
								</span>
								<div>
									Open <code className="px-1.5 py-0.5 bg-[var(--background)] text-emerald-400 rounded font-mono">chrome://extensions</code> or <code className="px-1.5 py-0.5 bg-[var(--background)] text-emerald-400 rounded font-mono">edge://extensions</code> and turn on <strong className="text-white">Developer Mode</strong>.
								</div>
							</li>

							<li className="flex items-start gap-2.5 bg-[#18181b] p-2.5 rounded-lg border border-zinc-800/80">
								<span className="w-5 h-5 rounded-full bg-zinc-800 text-emerald-400 font-bold font-mono text-[11px] flex items-center justify-center shrink-0">
									3
								</span>
								<div>
									Click <strong className="text-white">Load unpacked</strong> and select the opened extension folder.
								</div>
							</li>
						</ol>
					</div>
				</div>

				<div className="px-6 py-3 border-t border-zinc-800 bg-[#18181b] flex items-center justify-between text-xs text-zinc-400">
					<span>Extension bridge</span>
					<button
						type="button"
						onClick={onClose}
						className="px-4 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-white font-medium rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
					>
						Close
					</button>
				</div>
			</div>
		</div>
	);
};
