import React, { useState, useEffect } from "react";
import { Sidebar } from "../components/Sidebar";
import { ItemList } from "../components/ItemList";
import { ItemDetailPane } from "../components/ItemDetailPane";
import { DashboardOverview } from "./DashboardOverview";
import { SettingsView } from "./SettingsView";
import { GeneratorPane } from "../components/GeneratorPane";
import { ItemEditModal } from "../components/ItemEditModal";
import { OcrModal } from "../components/OcrModal";
import { ExtensionModal } from "../components/ExtensionModal";
import { CommandPalette } from "../components/CommandPalette";
import { Toast } from "../components/Toast";
import { useVault } from "../hooks/useVault";

interface MainWorkspaceProps {
	vault: ReturnType<typeof useVault>;
}

export const MainWorkspace: React.FC<MainWorkspaceProps> = ({ vault }) => {
	const [isExtensionModalOpen, setIsExtensionModalOpen] = useState(false);
	const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

	// Global keyboard shortcuts (Ctrl+K, Ctrl+N, Ctrl+L, ArrowUp/ArrowDown list navigation)
	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			const isMod = e.ctrlKey || e.metaKey;
			const target = e.target as HTMLElement | null;
			const isTyping =
				target &&
				(target.tagName === "INPUT" ||
					target.tagName === "TEXTAREA" ||
					target.tagName === "SELECT" ||
					target.isContentEditable);

			if (isMod && e.key.toLowerCase() === "k") {
				e.preventDefault();
				setIsCommandPaletteOpen((v) => !v);
				return;
			}
			if (isMod && e.key.toLowerCase() === "n") {
				e.preventDefault();
				vault.openCreateModal();
				return;
			}
			if (isMod && e.key.toLowerCase() === "l") {
				e.preventDefault();
				vault.lock();
				return;
			}

			const anyModalOpen =
				isCommandPaletteOpen ||
				isExtensionModalOpen ||
				vault.isEditModalOpen ||
				vault.isGeneratorOpen ||
				vault.isOcrModalOpen;

			if (!isTyping && !anyModalOpen && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
				if (vault.items.length === 0) return;
				e.preventDefault();
				const curIdx = vault.items.findIndex((i) => i.id === vault.selectedItemId);
				const nextIdx =
					e.key === "ArrowDown"
						? curIdx < 0 ? 0 : (curIdx + 1) % vault.items.length
						: curIdx <= 0 ? vault.items.length - 1 : curIdx - 1;
				vault.setSelectedItemId(vault.items[nextIdx].id);
			}
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [vault, isCommandPaletteOpen, isExtensionModalOpen]);

	const itemCounts = {
		all: vault.allItems.length,
		passwords: vault.allItems.filter((i) => i.type === "password").length,
		notes: vault.allItems.filter((i) => i.type === "note").length,
		personal_info: vault.allItems.filter((i) => i.type === "personal_info").length,
		credit_cards: vault.allItems.filter((i) => i.type === "card" && i.subtype === "credit_card").length,
		ids: vault.allItems.filter((i) => i.type === "card" && i.subtype !== "credit_card").length,
		totp: vault.allItems.filter((i) => i.type === "totp").length,
		env_files: vault.allItems.filter((i) => i.type === "env").length,
		favorites: vault.allItems.filter((i) => i.favorite).length,
		trash: vault.trashedItems.length,
	};

	return (
		<div className="flex-1 min-h-0 h-full w-full bg-[var(--background)] flex flex-col overflow-hidden select-none">
			<div className="flex-1 min-h-0 flex overflow-hidden">
				<Sidebar
					activeCategory={vault.activeCategory}
					setActiveCategory={vault.setActiveCategory}
					searchQuery={vault.searchQuery}
					setSearchQuery={vault.setSearchQuery}
					onLock={vault.lock}
					onOpenGenerator={() => vault.setIsGeneratorOpen(true)}
					onOpenOcr={() => vault.setIsOcrModalOpen(true)}
					onOpenSettings={() => vault.setActiveCategory("settings")}
					onOpenExtensionModal={() => setIsExtensionModalOpen(true)}
					onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
					clipboardCountdown={vault.clipboardCountdown}
					onClearClipboard={vault.clearClipboardNow}
					itemCounts={itemCounts}
				/>

				{vault.activeCategory === "dashboard" ? (
					<DashboardOverview
						items={vault.allItems}
						onSelectItem={(id) => {
							vault.setSelectedItemId(id);
							vault.setActiveCategory("all");
						}}
						onOpenGenerator={() => vault.setIsGeneratorOpen(true)}
						onAdd2fa={(issuer, accountName) => {
							vault.openCreateWithDefaults("totp", {
								type: "totp",
								title: `${issuer} (${accountName || "Account"})`,
								issuer,
								accountName,
								tags: ["2FA"],
							});
						}}
						onFixPassword={(item, newPassword) => {
							vault.openEditModal({
								...item,
								password: newPassword,
							});
						}}
					/>
				) : vault.activeCategory === "settings" ? (
					<SettingsView
						vault={vault}
						onBack={() => vault.setActiveCategory("all")}
					/>
				) : (
					<div className="flex-1 flex min-w-0 h-full min-h-0 overflow-hidden">
						<div className={`h-full min-h-0 ${vault.selectedItemId ? "hidden md:flex" : "flex w-full md:w-auto"}`}>
							<ItemList
								items={vault.items}
								selectedItemId={vault.selectedItemId}
								onSelectItem={vault.setSelectedItemId}
								activeCategory={vault.activeCategory}
								searchQuery={vault.searchQuery}
								onClearSearch={() => vault.setSearchQuery("")}
								onNewItem={() => vault.openCreateModal()}
								onToggleFavorite={vault.toggleFavorite}
								onCopySecret={vault.copySecret}
								onEmptyTrash={vault.emptyTrash}
								onBulkDelete={vault.bulkDeleteItems}
								onBulkFavorite={vault.bulkToggleFavorite}
								onBulkTag={vault.bulkAddTag}
							/>
						</div>

						<div className={`flex-1 h-full min-h-0 min-w-0 ${!vault.selectedItemId ? "hidden md:flex" : "flex w-full"}`}>
							<ItemDetailPane
								item={vault.selectedItem}
								onEdit={vault.openEditModal}
								onDelete={vault.deleteItem}
								onRestore={vault.restoreItem}
								onPermanentDelete={vault.permanentlyDeleteItem}
								onUpdateItem={vault.saveItem}
								onToggleFavorite={vault.toggleFavorite}
								onCopySecret={vault.copySecret}
								onBack={() => vault.setSelectedItemId(null)}
							/>
						</div>
					</div>
				)}
			</div>

			<CommandPalette
				isOpen={isCommandPaletteOpen}
				items={vault.allItems}
				onClose={() => setIsCommandPaletteOpen(false)}
				onSelectItem={(id) => {
					vault.setActiveCategory("all");
					vault.setSelectedItemId(id);
				}}
				onCopySecret={vault.copySecret}
				onNewItem={() => vault.openCreateModal()}
				onOpenGenerator={() => vault.setIsGeneratorOpen(true)}
				onOpenHealth={() => vault.setActiveCategory("dashboard")}
				onOpenSettings={() => vault.setActiveCategory("settings")}
				onLock={vault.lock}
			/>

			<GeneratorPane
				isOpen={vault.isGeneratorOpen}
				onClose={() => vault.setIsGeneratorOpen(false)}
				onCopySecret={vault.copySecret}
			/>

			<ItemEditModal
				isOpen={vault.isEditModalOpen}
				item={vault.editingItem}
				defaultType={vault.defaultEditType}
				defaultSubtype={vault.defaultEditSubtype}
				isCategoryLocked={vault.isCategoryLocked}
				initialValues={vault.initialEditValues}
				onClose={() => vault.setIsEditModalOpen(false)}
				onSave={async (item) => {
					await vault.saveItem(item);
				}}
			/>

			<OcrModal
				isOpen={vault.isOcrModalOpen}
				onClose={() => vault.setIsOcrModalOpen(false)}
				onSaveItem={async (item) => {
					return await vault.saveItem(item);
				}}
			/>

			<ExtensionModal
				isOpen={isExtensionModalOpen}
				onClose={() => setIsExtensionModalOpen(false)}
			/>

			{vault.toast && (
				<Toast
					message={vault.toast.message}
					type={vault.toast.type}
					action={vault.toast.action}
					onDismiss={vault.dismissToast}
					onPause={vault.pauseToast}
					onResume={vault.resumeToast}
				/>
			)}
		</div>
	);
};
