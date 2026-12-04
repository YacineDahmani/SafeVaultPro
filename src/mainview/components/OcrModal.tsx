import React, { useState, useEffect } from "react";
import { X, QrCode, Upload, Check, Loader2 } from "lucide-react";
import { vaultBackend } from "../../bun/vaultBackendApi";
import type { VaultItem } from "../../bun/types";

interface OcrModalProps {
	isOpen: boolean;
	onClose: () => void;
	onSaveItem: (item: VaultItem) => Promise<VaultItem>;
}

export const OcrModal: React.FC<OcrModalProps> = ({ isOpen, onClose, onSaveItem }) => {
	const [statusMsg, setStatusMsg] = useState("");
	const [isProcessing, setIsProcessing] = useState(false);
	const [parsedResult, setParsedResult] = useState<{
		issuer: string;
		accountName: string;
		secret: string;
	} | null>(null);

	useEffect(() => {
		if (!isOpen) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isOpen, onClose]);

	if (!isOpen) return null;

	const handleFileSelect = async (file: File) => {
		setIsProcessing(true);
		setStatusMsg("Parsing QR code image...");
		setParsedResult(null);

		try {
			const res = await vaultBackend.scanQrBlob(file);
			if (res && res.totpConfig && res.totpConfig.secret) {
				setParsedResult({
					issuer: res.totpConfig.issuer || "Scanned Service",
					accountName: res.totpConfig.accountName || "Account",
					secret: res.totpConfig.secret,
				});
				setStatusMsg("QR code parsed.");
			} else {
				setStatusMsg("No valid 2FA QR code (otpauth://) found in image.");
			}
		} catch (err: any) {
			setStatusMsg(`Error parsing QR code: ${err.message}`);
		} finally {
			setIsProcessing(false);
		}
	};

	const handleSaveImported = async () => {
		if (!parsedResult) return;
		const newItem: VaultItem = {
			id: `totp-ocr-${Date.now()}`,
			type: "totp",
			title: `${parsedResult.issuer} (${parsedResult.accountName})`,
			issuer: parsedResult.issuer,
			accountName: parsedResult.accountName,
			secret: parsedResult.secret,
			favorite: true,
			tags: ["2FA", "Scanned"],
			createdAt: Date.now(),
			updatedAt: Date.now(),
		};

		await onSaveItem(newItem);
		onClose();
	};

	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="ocr-modal-title"
			onClick={(e) => {
				if (e.target === e.currentTarget) onClose();
			}}
			className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 animate-fade-in select-none"
		>
			<div className="bg-[var(--surface)] border border-zinc-800 rounded-xl w-full max-w-md shadow-2xl p-6 text-zinc-200 space-y-4">
				<div className="flex items-center justify-between pb-3 border-b border-zinc-800">
					<div className="flex items-center gap-2">
						<QrCode className="w-5 h-5 text-sky-400" />
						<h2 id="ocr-modal-title" className="text-base font-bold text-white tracking-wide">
							Scan 2FA QR Code
						</h2>
					</div>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close QR scanner"
						className="p-1.5 text-zinc-400 hover:text-white rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
					>
						<X className="w-4 h-4" />
					</button>
				</div>

				<label className="border-2 border-dashed border-zinc-800 hover:border-sky-500/60 rounded-lg p-8 flex flex-col items-center justify-center text-center cursor-pointer bg-[var(--background)] transition-colors">
					{isProcessing ? (
						<Loader2 className="w-8 h-8 text-sky-400 mb-2 animate-spin" />
					) : (
						<Upload className="w-8 h-8 text-sky-400 mb-2" />
					)}
					<span className="text-xs font-semibold text-zinc-300">
						{isProcessing ? "Scanning QR image..." : "Select QR code image"}
					</span>
					<span className="text-[10px] text-zinc-500 font-mono mt-1">PNG, JPG, WEBP</span>
					<input
						type="file"
						accept="image/*"
						disabled={isProcessing}
						onChange={(e) => {
							if (e.target.files && e.target.files[0]) {
								handleFileSelect(e.target.files[0]);
							}
						}}
						className="hidden"
					/>
				</label>

				{statusMsg && (
					<p role="status" className="text-xs text-center font-mono text-zinc-400">
						{statusMsg}
					</p>
				)}

				{parsedResult && (
					<div className="p-4 bg-[var(--background)] border border-zinc-800 rounded-lg space-y-2 font-mono text-xs">
						<div className="text-emerald-400 font-bold flex items-center gap-1.5">
							<Check className="w-4 h-4" />
							<span>Secret Found</span>
						</div>
						<div><span className="text-zinc-500">Issuer:</span> {parsedResult.issuer}</div>
						<div><span className="text-zinc-500">Account:</span> {parsedResult.accountName}</div>
						<div className="truncate"><span className="text-zinc-500">Secret:</span> {parsedResult.secret}</div>

						<button
							type="button"
							onClick={handleSaveImported}
							className="w-full mt-3 py-2 bg-emerald-500 hover:bg-emerald-400 text-[#003824] font-bold rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
						>
							Save 2FA Code
						</button>
					</div>
				)}
			</div>
		</div>
	);
};
