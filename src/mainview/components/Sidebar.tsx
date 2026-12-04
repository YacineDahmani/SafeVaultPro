import React from "react";
import { SafeVaultLogo } from "./SafeVaultLogo";
import {
	KeyRound,
	FileText,
	User,
	CreditCard,
	BadgeCheck,
	LogOut,
	Smartphone,
	Activity,
	Settings,
	Search,
	Star,
	Zap,
	QrCode,
	Database,
	Puzzle,
	Code2,
	ExternalLink,
	X,
	Trash2,
	ClipboardX,
} from "lucide-react";
import type { NavCategory } from "../hooks/useVault";
import { openExternalUrl } from "../utils/browserOpener";

interface SidebarProps {
	activeCategory: NavCategory;
	setActiveCategory: (cat: NavCategory) => void;
	searchQuery: string;
	setSearchQuery: (query: string) => void;
	onLock: () => void;
	onOpenGenerator: () => void;
	onOpenOcr: () => void;
	onOpenSettings: () => void;
	onOpenExtensionModal: () => void;
	onOpenCommandPalette?: () => void;
	clipboardCountdown?: number;
	onClearClipboard?: () => void;
	itemCounts: {
		all: number;
		passwords: number;
		notes: number;
		personal_info: number;
		credit_cards: number;
		ids: number;
		totp: number;
		env_files: number;
		favorites: number;
		trash: number;
	};
}

export const Sidebar: React.FC<SidebarProps> = ({
	activeCategory,
	setActiveCategory,
	searchQuery,
	setSearchQuery,
	onLock,
	onOpenGenerator,
	onOpenOcr,
	onOpenExtensionModal,
	onOpenCommandPalette,
	clipboardCountdown = 0,
	onClearClipboard,
	itemCounts,
}) => {
	const navItems = [
		{ id: "all" as NavCategory, label: "All Items", icon: Database, count: itemCounts.all },
		{ id: "favorites" as NavCategory, label: "Favorites", icon: Star, count: itemCounts.favorites },
		{ id: "trash" as NavCategory, label: "Trash", icon: Trash2, count: itemCounts.trash },
	];

	const vaultItems = [
		{ id: "passwords" as NavCategory, label: "Passwords", icon: KeyRound, count: itemCounts.passwords },
		{ id: "notes" as NavCategory, label: "Notes", icon: FileText, count: itemCounts.notes },
		{ id: "personal_info" as NavCategory, label: "Identity", icon: User, count: itemCounts.personal_info },
		{ id: "credit_cards" as NavCategory, label: "Cards", icon: CreditCard, count: itemCounts.credit_cards },
		{ id: "ids" as NavCategory, label: "IDs", icon: BadgeCheck, count: itemCounts.ids },
		{ id: "totp" as NavCategory, label: "2FA", icon: Smartphone, count: itemCounts.totp },
		{ id: "env_files" as NavCategory, label: ".env", icon: Code2, count: itemCounts.env_files },
	];

	const securityItems = [
		{ id: "dashboard" as NavCategory, label: "Health", icon: Activity },
		{ id: "settings" as NavCategory, label: "Settings", icon: Settings },
	];

	return (
		<aside className="w-52 md:w-56 lg:w-64 shrink-0 bg-[var(--surface)] border-r border-zinc-800/80 flex flex-col h-full min-h-0 select-none text-zinc-300">
			<div className="p-4 border-b border-zinc-800/80 flex items-center justify-between shrink-0">
				<div className="flex items-center gap-2.5">
					<SafeVaultLogo className="w-7 h-7" />
					<h1 className="text-sm font-bold text-white tracking-tight leading-none">
						SafeVault<span className="text-emerald-400">Pro</span>
					</h1>
				</div>

				{onOpenCommandPalette && (
					<button
						type="button"
						onClick={onOpenCommandPalette}
						title="Command Palette (Ctrl+K)"
						className="px-1.5 py-0.5 rounded bg-[var(--background)] border border-zinc-800 text-[10px] font-mono text-zinc-400 hover:text-white hover:border-zinc-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
					>
						Ctrl+K
					</button>
				)}
			</div>

			<div className="p-3 shrink-0">
				<div className="relative">
					<Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-zinc-500 pointer-events-none" />
					<input
						type="text"
						aria-label="Search vault"
						value={searchQuery}
						onChange={(e) => setSearchQuery(e.target.value)}
						placeholder="Search vault..."
						className="w-full pl-8 pr-7 py-1.5 bg-[var(--background)] border border-zinc-800 rounded-md text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500/70 focus-visible:ring-1 focus-visible:ring-emerald-500 transition-colors font-sans"
					/>
					{searchQuery && (
						<button
							type="button"
							onClick={() => setSearchQuery("")}
							aria-label="Clear search"
							className="absolute right-2 top-2 p-0.5 text-zinc-500 hover:text-zinc-200 transition-colors"
						>
							<X className="w-3.5 h-3.5" />
						</button>
					)}
				</div>
			</div>

			<nav aria-label="Vault categories" className="flex-1 min-h-0 overflow-y-auto px-2 space-y-4 py-2 text-xs">
				<div className="space-y-0.5">
					{navItems.map((item) => {
						const Icon = item.icon;
						const isActive = activeCategory === item.id;
						return (
							<button
								key={item.id}
								type="button"
								onClick={() => setActiveCategory(item.id)}
								className={`w-full flex items-center justify-between px-3 py-2 rounded-md font-medium transition-colors relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
									isActive
										? "bg-[var(--elevated)] text-white"
										: "hover:bg-[#18181b] text-zinc-400 hover:text-zinc-200"
								}`}
							>
								{isActive && (
									<div className="absolute left-0 top-1.5 bottom-1.5 w-1 bg-emerald-500 rounded-r" />
								)}
								<div className="flex items-center gap-2.5">
									<Icon className={`w-4 h-4 ${isActive ? "text-emerald-400" : "text-zinc-400"}`} />
									<span>{item.label}</span>
								</div>
								<span className="text-[10px] font-mono tnum text-zinc-500 px-1.5 py-0.5 bg-[var(--background)] rounded">
									{item.count}
								</span>
							</button>
						);
					})}
				</div>

				<div>
					<div className="px-3 mb-1 text-[10px] font-semibold text-zinc-500 uppercase tracking-wider font-mono">
						Vault
					</div>
					<div className="space-y-0.5">
						{vaultItems.map((item) => {
							const Icon = item.icon;
							const isActive = activeCategory === item.id;
							return (
								<button
									key={item.id}
									type="button"
									onClick={() => setActiveCategory(item.id)}
									className={`w-full flex items-center justify-between px-3 py-2 rounded-md font-medium transition-colors relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
										isActive
											? "bg-[var(--elevated)] text-white"
											: "hover:bg-[#18181b] text-zinc-400 hover:text-zinc-200"
									}`}
								>
									{isActive && (
										<div className="absolute left-0 top-1.5 bottom-1.5 w-1 bg-emerald-500 rounded-r" />
									)}
									<div className="flex items-center gap-2.5">
										<Icon className={`w-4 h-4 ${isActive ? "text-emerald-400" : "text-zinc-400"}`} />
										<span>{item.label}</span>
									</div>
									<span className="text-[10px] font-mono tnum text-zinc-500 px-1.5 py-0.5 bg-[var(--background)] rounded">
										{item.count}
									</span>
								</button>
							);
						})}
					</div>
				</div>

				<div>
					<div className="px-3 mb-1 text-[10px] font-semibold text-zinc-500 uppercase tracking-wider font-mono">
						Security
					</div>
					<div className="space-y-0.5">
						{securityItems.map((item) => {
							const Icon = item.icon;
							const isActive = activeCategory === item.id;
							return (
								<button
									key={item.id}
									type="button"
									onClick={() => setActiveCategory(item.id)}
									className={`w-full flex items-center justify-between px-3 py-2 rounded-md font-medium transition-colors relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
										isActive
											? "bg-[var(--elevated)] text-white"
											: "hover:bg-[#18181b] text-zinc-400 hover:text-zinc-200"
									}`}
								>
									{isActive && (
										<div className="absolute left-0 top-1.5 bottom-1.5 w-1 bg-emerald-500 rounded-r" />
									)}
									<div className="flex items-center gap-2.5">
										<Icon className={`w-4 h-4 ${isActive ? "text-emerald-400" : "text-zinc-400"}`} />
										<span>{item.label}</span>
									</div>
								</button>
							);
						})}
					</div>
				</div>

				<div>
					<div className="px-3 mb-1 text-[10px] font-semibold text-zinc-500 uppercase tracking-wider font-mono">
						Tools
					</div>
					<div className="space-y-0.5">
						<button
							type="button"
							onClick={onOpenGenerator}
							className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md font-medium text-zinc-400 hover:text-white hover:bg-[#18181b] transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
						>
							<Zap className="w-4 h-4 text-emerald-400" />
							<span>Generator</span>
						</button>
						<button
							type="button"
							onClick={onOpenOcr}
							className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md font-medium text-zinc-400 hover:text-white hover:bg-[#18181b] transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
						>
							<QrCode className="w-4 h-4 text-sky-400" />
							<span>Scan QR</span>
						</button>
						<button
							type="button"
							onClick={onOpenExtensionModal}
							className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md font-medium text-zinc-400 hover:text-white hover:bg-[#18181b] transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
						>
							<Puzzle className="w-4 h-4 text-purple-400" />
							<span>Extension</span>
						</button>
					</div>
				</div>
			</nav>

			{clipboardCountdown > 0 && (
				<div className="mx-3 mb-2 px-2.5 py-1.5 rounded-lg bg-[var(--background)] border border-emerald-500/30 flex items-center justify-between text-[11px] font-mono">
					<span className="text-emerald-400 tnum">Clipboard: {clipboardCountdown}s</span>
					{onClearClipboard && (
						<button
							type="button"
							onClick={onClearClipboard}
							title="Clear clipboard now"
							className="text-zinc-400 hover:text-white flex items-center gap-1 transition-colors"
						>
							<ClipboardX className="w-3.5 h-3.5" />
							<span>Clear</span>
						</button>
					)}
				</div>
			)}

			<div className="p-3 border-t border-zinc-800/80 bg-[var(--background)]/60 flex items-center justify-between">
				<a
					href="https://github.com/YacineDahmani"
					onClick={(e) => {
						e.preventDefault();
						openExternalUrl("https://github.com/YacineDahmani");
					}}
					className="text-[11px] font-mono text-zinc-400 hover:text-emerald-400 hover:underline flex items-center gap-1 transition-colors cursor-pointer"
					title="Open YacineDahmani GitHub Profile in browser"
				>
					<span>YacineDahmani © 2026</span>
					<ExternalLink className="w-3 h-3 text-zinc-500" />
				</a>
				<button
					type="button"
					onClick={onLock}
					title="Lock vault (Ctrl+L)"
					className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[var(--elevated)] hover:bg-red-950/40 text-zinc-300 hover:text-red-400 border border-zinc-800 hover:border-red-800/50 rounded-md text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
				>
					<LogOut className="w-3.5 h-3.5" />
					<span>Lock</span>
				</button>
			</div>
		</aside>
	);
};
