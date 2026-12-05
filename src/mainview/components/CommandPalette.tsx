import React, { useState, useEffect, useMemo, useRef } from "react";
import { Search, Copy, KeyRound, Plus, Zap, Lock, Activity, Settings, X } from "lucide-react";
import type { VaultItem } from "../../bun/types";
import { VaultItemIcon } from "./VaultItemIcon";

interface CommandPaletteProps {
	isOpen: boolean;
	items: VaultItem[];
	onClose: () => void;
	onSelectItem: (id: string) => void;
	onCopySecret: (text: string, label?: string) => void;
	onNewItem: () => void;
	onOpenGenerator: () => void;
	onOpenHealth: () => void;
	onOpenSettings: () => void;
	onLock: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
	isOpen,
	items,
	onClose,
	onSelectItem,
	onCopySecret,
	onNewItem,
	onOpenGenerator,
	onOpenHealth,
	onOpenSettings,
	onLock,
}) => {
	const [query, setQuery] = useState("");
	const [activeIndex, setActiveIndex] = useState(0);
	const inputRef = useRef<HTMLInputElement | null>(null);

	useEffect(() => {
		if (isOpen) {
			setQuery("");
			setActiveIndex(0);
			setTimeout(() => inputRef.current?.focus(), 0);
		}
	}, [isOpen]);

	const filteredItems = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) return items.slice(0, 8);
		return items
			.filter((item) => {
				if (item.title.toLowerCase().includes(q)) return true;
				if (item.tags.some((t) => t.toLowerCase().includes(q))) return true;
				if (item.type === "password") {
					return (
						item.username.toLowerCase().includes(q) ||
						(item.url || "").toLowerCase().includes(q)
					);
				}
				if (item.type === "totp") {
					return item.issuer.toLowerCase().includes(q) || item.accountName.toLowerCase().includes(q);
				}
				return false;
			})
			.slice(0, 10);
	}, [items, query]);

	const quickActions = useMemo(
		() => [
			{ id: "new", label: "New Vault Item", shortcut: "Ctrl+N", icon: Plus, run: onNewItem },
			{ id: "gen", label: "Open Password Generator", shortcut: "", icon: Zap, run: onOpenGenerator },
			{ id: "health", label: "Open Password Health", shortcut: "", icon: Activity, run: onOpenHealth },
			{ id: "settings", label: "Open Settings", shortcut: "", icon: Settings, run: onOpenSettings },
			{ id: "lock", label: "Lock Vault", shortcut: "Ctrl+L", icon: Lock, run: onLock },
		],
		[onNewItem, onOpenGenerator, onOpenHealth, onOpenSettings, onLock]
	);

	const filteredActions = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) return quickActions;
		return quickActions.filter((a) => a.label.toLowerCase().includes(q));
	}, [quickActions, query]);

	const totalResults = filteredItems.length + filteredActions.length;

	useEffect(() => {
		if (activeIndex >= totalResults) {
			setActiveIndex(Math.max(0, totalResults - 1));
		}
	}, [totalResults, activeIndex]);

	useEffect(() => {
		if (!isOpen) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				e.preventDefault();
				onClose();
				return;
			}
			if (e.key === "ArrowDown") {
				e.preventDefault();
				setActiveIndex((prev) => (totalResults > 0 ? (prev + 1) % totalResults : 0));
				return;
			}
			if (e.key === "ArrowUp") {
				e.preventDefault();
				setActiveIndex((prev) => (totalResults > 0 ? (prev - 1 + totalResults) % totalResults : 0));
				return;
			}
			if (e.key === "Enter" && totalResults > 0) {
				e.preventDefault();
				if (activeIndex < filteredItems.length) {
					const item = filteredItems[activeIndex];
					if (e.shiftKey && item.type === "password" && item.username) {
						onCopySecret(item.username, "Username");
						onClose();
					} else if ((e.ctrlKey || e.metaKey) && item.type === "password" && item.password) {
						onCopySecret(item.password, "Password");
						onClose();
					} else {
						onSelectItem(item.id);
						onClose();
					}
				} else {
					const action = filteredActions[activeIndex - filteredItems.length];
					if (action) {
						action.run();
						onClose();
					}
				}
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isOpen, totalResults, activeIndex, filteredItems, filteredActions, onClose, onSelectItem, onCopySecret]);

	if (!isOpen) return null;

	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-label="Command palette"
			onClick={(e) => {
				if (e.target === e.currentTarget) onClose();
			}}
			className="fixed inset-0 z-50 bg-black/75 flex items-start justify-center pt-20 p-4 animate-fade-in select-none"
		>
			<div className="w-full max-w-xl bg-[var(--surface)] border border-zinc-800 rounded-xl shadow-2xl overflow-hidden text-zinc-200">
				<div className="px-4 py-3 border-b border-zinc-800 flex items-center gap-3">
					<Search className="w-4 h-4 text-zinc-500 shrink-0" />
					<input
						ref={inputRef}
						type="text"
						value={query}
						onChange={(e) => {
							setQuery(e.target.value);
							setActiveIndex(0);
						}}
						placeholder="Search vault items or run a command..."
						className="flex-1 bg-transparent text-sm text-white placeholder-zinc-500 focus:outline-none"
					/>
					<button
						type="button"
						onClick={onClose}
						aria-label="Close command palette"
						className="p-1 text-zinc-500 hover:text-white rounded"
					>
						<X className="w-4 h-4" />
					</button>
				</div>

				<div className="max-h-96 overflow-y-auto p-2 space-y-3">
					{filteredItems.length > 0 && (
						<div>
							<div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
								Vault Items
							</div>
							<div className="space-y-0.5">
								{filteredItems.map((item, idx) => {
									const isSelected = activeIndex === idx;
									return (
										<div
											key={item.id}
											onMouseEnter={() => setActiveIndex(idx)}
											onClick={() => {
												onSelectItem(item.id);
												onClose();
											}}
											className={`px-2.5 py-2 rounded-lg flex items-center justify-between gap-3 cursor-pointer transition-colors ${
												isSelected ? "bg-[var(--elevated)] text-white" : "text-zinc-300 hover:bg-[#18181b]"
											}`}
										>
											<div className="flex items-center gap-2.5 min-w-0">
												<div className="w-7 h-7 rounded-md bg-[var(--background)] border border-zinc-800 flex items-center justify-center shrink-0">
													<VaultItemIcon item={item} size="sm" />
												</div>
												<div className="min-w-0">
													<div className="text-xs font-semibold truncate">{item.title}</div>
													{item.type === "password" && (
														<div className="text-[11px] font-mono text-zinc-500 truncate">
															{item.username || item.url || "Password"}
														</div>
													)}
												</div>
											</div>
											{item.type === "password" && (
												<button
													type="button"
													onClick={(e) => {
														e.stopPropagation();
														onCopySecret(item.password, "Password");
														onClose();
													}}
													className="px-2 py-1 rounded bg-[var(--background)] border border-zinc-800 hover:border-emerald-500/50 text-[10px] font-mono text-emerald-400 flex items-center gap-1 shrink-0"
												>
													<Copy className="w-3 h-3" />
													<span>Password</span>
												</button>
											)}
										</div>
									);
								})}
							</div>
						</div>
					)}

					{filteredActions.length > 0 && (
						<div>
							<div className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
								Actions
							</div>
							<div className="space-y-0.5">
								{filteredActions.map((act, idx) => {
									const globalIdx = filteredItems.length + idx;
									const Icon = act.icon;
									const isSelected = activeIndex === globalIdx;
									return (
										<button
											key={act.id}
											type="button"
											onMouseEnter={() => setActiveIndex(globalIdx)}
											onClick={() => {
												act.run();
												onClose();
											}}
											className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between text-xs transition-colors ${
												isSelected ? "bg-[var(--elevated)] text-white" : "text-zinc-300 hover:bg-[#18181b]"
											}`}
										>
											<span className="flex items-center gap-2.5">
												<Icon className="w-3.5 h-3.5 text-emerald-400" />
												<span>{act.label}</span>
											</span>
											{act.shortcut && (
												<kbd className="px-1.5 py-0.5 rounded bg-[var(--background)] border border-zinc-800 text-[10px] font-mono text-zinc-500">
													{act.shortcut}
												</kbd>
											)}
										</button>
									);
								})}
							</div>
						</div>
					)}

					{totalResults === 0 && (
						<div className="py-10 text-center text-xs text-zinc-500">
							<KeyRound className="w-6 h-6 mx-auto mb-2 text-zinc-700" />
							No matching items or commands.
						</div>
					)}
				</div>

				<div className="px-4 py-2 border-t border-zinc-800 bg-[var(--background)] flex items-center justify-between text-[10px] font-mono text-zinc-500">
					<span>Enter: open • Ctrl+Enter: copy password • Shift+Enter: copy username</span>
					<span>Esc: close</span>
				</div>
			</div>
		</div>
	);
};
