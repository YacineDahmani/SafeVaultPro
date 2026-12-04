import React from "react";
import { CheckCircle, Info, AlertTriangle, Star, Trash2, Copy, Lock, RotateCcw, X } from "lucide-react";

export type ToastType =
	| "success"
	| "info"
	| "warning"
	| "favorite"
	| "unfavorite"
	| "delete"
	| "copy"
	| "lock";

interface ToastProps {
	message: string;
	type?: ToastType;
	action?: {
		label: string;
		onClick: () => void;
	};
	onDismiss?: () => void;
	onPause?: () => void;
	onResume?: () => void;
}

export const Toast: React.FC<ToastProps> = ({
	message,
	type = "success",
	action,
	onDismiss,
	onPause,
	onResume,
}) => {
	const getIconAndStyle = () => {
		switch (type) {
			case "favorite":
				return {
					icon: <Star className="w-4 h-4 text-amber-400 fill-amber-400 shrink-0" />,
					border: "border-amber-500/40",
				};
			case "unfavorite":
				return {
					icon: <Star className="w-4 h-4 text-zinc-400 shrink-0" />,
					border: "border-zinc-700",
				};
			case "delete":
				return {
					icon: <Trash2 className="w-4 h-4 text-red-400 shrink-0" />,
					border: "border-red-500/40",
				};
			case "copy":
				return {
					icon: <Copy className="w-4 h-4 text-emerald-400 shrink-0" />,
					border: "border-emerald-500/40",
				};
			case "lock":
				return {
					icon: <Lock className="w-4 h-4 text-zinc-400 shrink-0" />,
					border: "border-zinc-800",
				};
			case "info":
				return {
					icon: <Info className="w-4 h-4 text-sky-400 shrink-0" />,
					border: "border-sky-500/40",
				};
			case "warning":
				return {
					icon: <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />,
					border: "border-amber-500/40",
				};
			case "success":
			default:
				return {
					icon: <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />,
					border: "border-emerald-500/40",
				};
		}
	};

	const style = getIconAndStyle();

	return (
		<div
			role="status"
			aria-live="polite"
			onMouseEnter={onPause}
			onMouseLeave={onResume}
			onFocus={onPause}
			onBlur={onResume}
			className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 bg-[#18181b] text-white border ${style.border} rounded-xl shadow-2xl transition-colors animate-slide-up select-none`}
		>
			{style.icon}
			<span className="text-xs font-semibold text-zinc-200">{message}</span>
			{action && (
				<button
					type="button"
					onClick={action.onClick}
					className="ml-1 px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-white font-semibold rounded text-xs transition-colors flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
				>
					<RotateCcw className="w-3 h-3 text-emerald-400" />
					<span>{action.label}</span>
				</button>
			)}
			{onDismiss && (
				<button
					type="button"
					onClick={onDismiss}
					aria-label="Dismiss notification"
					className="p-1 rounded text-zinc-500 hover:text-zinc-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
				>
					<X className="w-3.5 h-3.5" />
				</button>
			)}
		</div>
	);
};
