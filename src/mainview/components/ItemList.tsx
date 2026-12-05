import React, { useState, useMemo, useEffect } from "react";
import {
	Plus,
	Star,
	Lock,
	Search,
	Copy,
	Check,
	Tag,
	X,
	ArrowUpDown,
	Trash2,
	CheckSquare,
	Square,
} from "lucide-react";
import type { VaultItem, VaultItemType } from "../../bun/types";
import type { NavCategory } from "../hooks/useVault";
import { evaluatePasswordStrength } from "../../bun/crypto/vaultCrypto";
import { VaultItemIcon } from "./VaultItemIcon";

interface ItemListProps {
	items: VaultItem[];
	selectedItemId: string | null;
	onSelectItem: (id: string) => void;
	activeCategory: NavCategory;
	searchQuery?: string;
	onClearSearch?: () => void;
	onNewItem: (type?: VaultItemType) => void;
	onToggleFavorite: (id: string) => void;
	onCopySecret?: (text: string, label?: string) => void;
	onEmptyTrash?: () => void;
	onBulkDelete?: (ids: string[]) => void;
	onBulkFavorite?: (ids: string[], favorite: boolean) => void;
	onBulkTag?: (ids: string[], tag: string) => void;
}

type SortOrder = "recent" | "alpha" | "strength";

const SORT_LABELS: Record<SortOrder, string> = {
	recent: "Recent",
	alpha: "A–Z",
	strength: "Weakest",
};

export const ItemList: React.FC<ItemListProps> = ({
	items,
	selectedItemId,
	onSelectItem,
	activeCategory,
	searchQuery,
	onClearSearch,
	onNewItem,
	onToggleFavorite,
	onCopySecret,
	onEmptyTrash,
	onBulkDelete,
	onBulkFavorite,
	onBulkTag,
}) => {
	const [copiedItemId, setCopiedItemId] = useState<string | null>(null);
	const [activeTag, setActiveTag] = useState<string | null>(null);
	const [sortBy, setSortBy] = useState<SortOrder>("recent");
	const [selectedIds, setSelectedIds] = useState<string[]>([]);
	const [bulkTagInput, setBulkTagInput] = useState("");
	const [showBulkTagInput, setShowBulkTagInput] = useState(false);

	useEffect(() => {
		setSelectedIds([]);
		setShowBulkTagInput(false);
		setBulkTagInput("");
	}, [activeCategory]);

	const getCategoryTitle = () => {
		switch (activeCategory) {
			case "passwords":
				return "Passwords";
			case "notes":
				return "Notes";
			case "personal_info":
				return "Identity";
			case "credit_cards":
				return "Cards";
			case "ids":
				return "IDs";
			case "totp":
				return "2FA";
			case "env_files":
				return ".env Files";
			case "favorites":
				return "Favorites";
			case "trash":
				return "Trash";
			default:
				return "All Items";
		}
	};

	const getItemSubtitle = (item: VaultItem) => {
		switch (item.type) {
			case "password":
				return item.username || item.url || "Password";
			case "card":
				return `${item.subtype.replace("_", " ").toUpperCase()} • ${item.cardholderName || "Card"}`;
			case "totp":
				return `${item.issuer} (${item.accountName})`;
			case "note":
				return item.content.slice(0, 40) + (item.content.length > 40 ? "..." : "");
			case "personal_info":
				return `${item.fullName} • ${item.email || item.city || "Profile"}`;
			case "env":
				return `${item.environment || "ENV"} • ${item.project || "Project"}`;
		}
	};

	const renderEntropyDot = (item: VaultItem) => {
		if (item.type !== "password") return null;
		const st = evaluatePasswordStrength(item.password);
		return (
			<span
				className={`w-1.5 h-1.5 rounded-full shrink-0 ${st.bg}`}
				title={`${st.label} (${st.bits} bits)`}
			/>
		);
	};

	const handleQuickCopy = (e: React.MouseEvent, item: VaultItem) => {
		e.stopPropagation();
		let textToCopy = "";
		let label = "Secret";

		if (item.type === "password") {
			textToCopy = item.password;
			label = "Password";
		} else if (item.type === "card") {
			textToCopy = item.number;
			label = "Card Number";
		} else if (item.type === "note") {
			textToCopy = item.content;
			label = "Note Content";
		} else if (item.type === "personal_info") {
			textToCopy = item.fullName;
			label = "Full Name";
		} else if (item.type === "env") {
			textToCopy = item.content;
			label = ".env Content";
		}

		if (textToCopy) {
			if (onCopySecret) {
				onCopySecret(textToCopy, label);
			} else if (navigator.clipboard) {
				navigator.clipboard.writeText(textToCopy);
			}
			setCopiedItemId(item.id);
			setTimeout(() => {
				setCopiedItemId((curr) => (curr === item.id ? null : curr));
			}, 1800);
		}
	};

	const availableTags = useMemo(() => {
		const tagSet = new Set<string>();
		items.forEach((item) => {
			if (Array.isArray(item.tags)) {
				item.tags.forEach((t) => {
					if (t && t.trim()) tagSet.add(t.trim());
				});
			}
		});
		return Array.from(tagSet).sort();
	}, [items]);

	const processedItems = useMemo(() => {
		let result = items;
		if (activeTag) {
			result = result.filter(
				(item) =>
					Array.isArray(item.tags) &&
					item.tags.some((t) => t.toLowerCase() === activeTag.toLowerCase())
			);
		}
		return [...result].sort((a, b) => {
			if (sortBy === "alpha") return a.title.localeCompare(b.title);
			if (sortBy === "strength") {
				const aBits = a.type === "password" ? evaluatePasswordStrength(a.password).bits : 100;
				const bBits = b.type === "password" ? evaluatePasswordStrength(b.password).bits : 100;
				return aBits - bBits;
			}
			return (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt);
		});
	}, [items, activeTag, sortBy]);

	const toggleSelectId = (id: string) => {
		setSelectedIds((prev) =>
			prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
		);
	};

	const handleRowClick = (e: React.MouseEvent, item: VaultItem) => {
		if ((e.ctrlKey || e.metaKey) && activeCategory !== "trash") {
			e.preventDefault();
			toggleSelectId(item.id);
			return;
		}
		onSelectItem(item.id);
	};

	const isTrash = activeCategory === "trash";

	return (
		<div className="w-full md:w-72 lg:w-80 h-full min-h-0 bg-[var(--surface)] border-r border-zinc-800/80 flex flex-col select-none">
			<div className="p-4 border-b border-zinc-800/80 flex items-center justify-between gap-2 shrink-0">
				<div className="min-w-0">
					<h2 className="text-sm font-bold text-white tracking-tight truncate">{getCategoryTitle()}</h2>
					<span className="text-[11px] font-mono tnum text-zinc-500">
						{processedItems.length} {processedItems.length === 1 ? "item" : "items"}
					</span>
				</div>

				<div className="flex items-center gap-1.5 shrink-0">
					<button
						type="button"
						onClick={() => {
							setSortBy((prev) => (prev === "recent" ? "alpha" : prev === "alpha" ? "strength" : "recent"));
						}}
						title="Cycle sort order"
						className="px-2 py-1.5 rounded-md bg-[var(--elevated)] border border-zinc-800 text-zinc-400 hover:text-white transition-colors flex items-center gap-1 text-[11px] font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
					>
						<ArrowUpDown className="w-3 h-3" />
						<span>{SORT_LABELS[sortBy]}</span>
					</button>

					{isTrash ? (
						onEmptyTrash && processedItems.length > 0 && (
							<button
								type="button"
								onClick={onEmptyTrash}
								className="flex items-center gap-1 px-2.5 py-1.5 bg-red-950/60 hover:bg-red-900/70 text-red-300 border border-red-800/70 font-semibold rounded-md text-xs transition-colors"
							>
								<Trash2 className="w-3.5 h-3.5" />
								<span>Empty</span>
							</button>
						)
					) : (
						<button
							type="button"
							onClick={() => onNewItem()}
							title="New item (Ctrl+N)"
							className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-[#003824] font-semibold rounded-md text-xs transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
						>
							<Plus className="w-3.5 h-3.5" />
							<span>New</span>
						</button>
					)}
				</div>
			</div>

			{/* Bulk Action Bar */}
			{selectedIds.length > 0 && !isTrash && (
				<div className="px-3 py-2 border-b border-zinc-800 bg-[#18181b] space-y-2 shrink-0">
					<div className="flex items-center justify-between text-xs">
						<span className="font-mono text-emerald-400 font-semibold tnum">
							{selectedIds.length} selected
						</span>
						<div className="flex items-center gap-1">
							{onBulkFavorite && (
								<button
									type="button"
									onClick={() => {
										onBulkFavorite(selectedIds, true);
										setSelectedIds([]);
									}}
									title="Favorite selected"
									aria-label="Favorite selected items"
									className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-amber-400"
								>
									<Star className="w-3.5 h-3.5" />
								</button>
							)}
							{onBulkTag && (
								<button
									type="button"
									onClick={() => setShowBulkTagInput((v) => !v)}
									title="Add tag to selected"
									aria-label="Tag selected items"
									className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
								>
									<Tag className="w-3.5 h-3.5" />
								</button>
							)}
							{onBulkDelete && (
								<button
									type="button"
									onClick={() => {
										onBulkDelete(selectedIds);
										setSelectedIds([]);
									}}
									title="Move selected to Trash"
									aria-label="Move selected items to trash"
									className="p-1.5 rounded bg-red-950/60 hover:bg-red-900/70 text-red-300"
								>
									<Trash2 className="w-3.5 h-3.5" />
								</button>
							)}
							<button
								type="button"
								onClick={() => setSelectedIds([])}
								aria-label="Clear selection"
								className="p-1.5 rounded text-zinc-400 hover:text-white"
							>
								<X className="w-3.5 h-3.5" />
							</button>
						</div>
					</div>
					{showBulkTagInput && onBulkTag && (
						<form
							onSubmit={(e) => {
								e.preventDefault();
								if (!bulkTagInput.trim()) return;
								onBulkTag(selectedIds, bulkTagInput.trim());
								setBulkTagInput("");
								setShowBulkTagInput(false);
								setSelectedIds([]);
							}}
							className="flex items-center gap-1.5"
						>
							<input
								type="text"
								value={bulkTagInput}
								onChange={(e) => setBulkTagInput(e.target.value)}
								placeholder="Tag name..."
								className="flex-1 px-2 py-1 bg-[var(--background)] border border-zinc-700 rounded text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
							/>
							<button
								type="submit"
								className="px-2.5 py-1 bg-emerald-500 text-[#003824] font-bold rounded text-xs"
							>
								Apply
							</button>
						</form>
					)}
				</div>
			)}

			{availableTags.length > 0 && (
				<div className="px-3 py-2 border-b border-zinc-800/60 bg-[#0e0e10] shrink-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar text-[11px]">
					<Tag className="w-3 h-3 text-zinc-500 shrink-0 mr-0.5" />
					<button
						type="button"
						onClick={() => setActiveTag(null)}
						className={`px-2 py-0.5 rounded-full shrink-0 font-medium transition-colors ${
							activeTag === null
								? "bg-zinc-700 text-white font-semibold"
								: "text-zinc-400 hover:text-zinc-200 bg-[#18181b]"
						}`}
					>
						All
					</button>
					{availableTags.map((tag) => (
						<button
							type="button"
							key={tag}
							onClick={() => setActiveTag(activeTag === tag ? null : tag)}
							className={`px-2 py-0.5 rounded-full shrink-0 font-medium transition-colors flex items-center gap-1 ${
								activeTag === tag
									? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
									: "text-zinc-400 hover:text-zinc-200 bg-[#18181b] border border-zinc-800"
							}`}
						>
							<span>{tag}</span>
							{activeTag === tag && <X className="w-2.5 h-2.5" />}
						</button>
					))}
				</div>
			)}

			<div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
				{processedItems.length === 0 ? (
					searchQuery || activeTag ? (
						<div className="text-center py-12 px-4 text-zinc-500 space-y-3">
							<Search className="w-7 h-7 mx-auto text-zinc-600" />
							<div>
								<p className="text-xs text-zinc-300 font-medium">
									{searchQuery ? `No matches for "${searchQuery}"` : `No items tagged with "${activeTag}"`}
								</p>
								<p className="text-[11px] text-zinc-500 mt-0.5">
									Check your spelling or reset filters.
								</p>
							</div>
							<div className="flex items-center justify-center gap-2">
								{searchQuery && onClearSearch && (
									<button
										type="button"
										onClick={onClearSearch}
										className="px-3 py-1.5 bg-[var(--elevated)] hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-700 rounded-md text-xs font-medium transition-colors"
									>
										Clear Search
									</button>
								)}
								{activeTag && (
									<button
										type="button"
										onClick={() => setActiveTag(null)}
										className="px-3 py-1.5 bg-[var(--elevated)] hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-700 rounded-md text-xs font-medium transition-colors"
									>
										Reset Tag
									</button>
								)}
							</div>
						</div>
					) : (
						<div className="text-center py-12 px-4 text-zinc-500 space-y-2">
							{isTrash ? <Trash2 className="w-8 h-8 mx-auto text-zinc-600" /> : <Lock className="w-8 h-8 mx-auto text-zinc-600" />}
							<p className="text-xs">
								{isTrash ? "Trash is empty. Deleted items stay here for 30 days." : "No items in this category."}
							</p>
							{!isTrash && (
								<button
									type="button"
									onClick={() => onNewItem()}
									className="text-xs text-emerald-400 hover:underline font-medium"
								>
									Add Item
								</button>
							)}
						</div>
					)
				) : (
					processedItems.map((item) => {
						const isSelected = selectedItemId === item.id;
						const isBulkSelected = selectedIds.includes(item.id);
						const isCopied = copiedItemId === item.id;

						return (
							<div
								key={item.id}
								onClick={(e) => handleRowClick(e, item)}
								className={`group w-full p-2.5 rounded-lg flex items-center justify-between cursor-pointer transition-colors border relative ${
									isSelected
										? "bg-[var(--elevated)] border-zinc-700 text-white"
										: isBulkSelected
										? "bg-emerald-950/20 border-emerald-700/50 text-white"
										: "bg-[var(--background)]/40 border-zinc-800/50 hover:bg-[#18181b] hover:border-zinc-800 text-zinc-300"
								}`}
							>
								{isSelected && (
									<div className="absolute left-0 top-2 bottom-2 w-1 bg-emerald-500 rounded-r" />
								)}

								<div className="flex items-center gap-2.5 min-w-0 flex-1">
									{!isTrash && (
										<button
											type="button"
											onClick={(e) => {
												e.stopPropagation();
												toggleSelectId(item.id);
											}}
											aria-label={isBulkSelected ? `Deselect ${item.title}` : `Select ${item.title}`}
											className={`shrink-0 transition-opacity ${
												isBulkSelected || selectedIds.length > 0
													? "opacity-100 text-emerald-400"
													: "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 text-zinc-500 hover:text-zinc-200"
											}`}
										>
											{isBulkSelected ? (
												<CheckSquare className="w-3.5 h-3.5" />
											) : (
												<Square className="w-3.5 h-3.5" />
											)}
										</button>
									)}

									<div className="w-8 h-8 rounded-lg bg-[var(--background)] border border-zinc-800 flex items-center justify-center shrink-0">
										<VaultItemIcon item={item} size="sm" />
									</div>

									<div className="min-w-0 flex-1">
										<div className="flex items-center gap-1.5">
											<span className="text-xs font-semibold text-white truncate">
												{item.title}
											</span>
											{renderEntropyDot(item)}
										</div>
										<p className="text-[11px] text-zinc-500 font-mono truncate mt-0.5">
											{getItemSubtitle(item)}
										</p>
									</div>
								</div>

								{!isTrash && (
									<div className="flex items-center gap-0.5 shrink-0 ml-1">
										<button
											type="button"
											onClick={(e) => handleQuickCopy(e, item)}
											aria-label={`Copy ${item.title} secret`}
											title={
												isCopied
													? "Copied"
													: item.type === "password"
													? "Copy Password"
													: "Copy Secret"
											}
											className={`p-1.5 rounded transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
												isCopied
													? "text-emerald-400 bg-emerald-500/10 opacity-100"
													: "text-zinc-500 hover:text-emerald-400 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-zinc-800"
											}`}
										>
											{isCopied ? (
												<Check className="w-3.5 h-3.5 text-emerald-400" />
											) : (
												<Copy className="w-3.5 h-3.5" />
											)}
										</button>

										<button
											type="button"
											onClick={(e) => {
												e.stopPropagation();
												onToggleFavorite(item.id);
											}}
											aria-label={item.favorite ? `Unfavorite ${item.title}` : `Favorite ${item.title}`}
											className="p-1.5 rounded text-zinc-600 hover:text-amber-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
											title="Toggle Favorite"
										>
											<Star
												className={`w-3.5 h-3.5 ${
													item.favorite
														? "fill-amber-400 text-amber-400"
														: "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
												}`}
											/>
										</button>
									</div>
								)}
							</div>
						);
					})
				)}
			</div>
		</div>
	);
};
