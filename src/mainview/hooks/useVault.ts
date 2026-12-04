import { useCallback, useEffect, useRef, useState } from "react";
import { vaultBackend } from "../../bun/vaultBackendApi";
import { getVaultSettings, saveVaultSettings, type VaultSettings } from "../../bun/db/settingsStorage";
import type { VaultItem, VaultItemType, CardSubtype } from "../../bun/types";
import type { ToastType } from "../components/Toast";
import { getBridgeAuthHeaders } from "../utils/bridgeToken";

export type NavCategory =
	| "dashboard"
	| "all"
	| "passwords"
	| "notes"
	| "personal_info"
	| "credit_cards"
	| "ids"
	| "totp"
	| "env_files"
	| "favorites"
	| "trash"
	| "settings";

export function useVault() {
	const [isConfigured, setIsConfigured] = useState<boolean>(false);
	const [isUnlocked, setIsUnlocked] = useState<boolean>(false);
	const [items, setItems] = useState<VaultItem[]>([]);
	const [allItems, setAllItems] = useState<VaultItem[]>([]);
	const [trashedItems, setTrashedItems] = useState<VaultItem[]>([]);
	const [activeCategory, setActiveCategory] = useState<NavCategory>("all");
	const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
	const [searchQuery, setSearchQuery] = useState<string>("");
	const [toast, setToast] = useState<{ message: string; type?: ToastType; action?: { label: string; onClick: () => void } } | null>(null);
	const [clipboardCountdown, setClipboardCountdown] = useState<number>(0);

	const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const toastDurationRef = useRef<number>(3500);
	const clipboardIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

	// Settings state & persistence
	const [settings, setSettings] = useState<VaultSettings>(() => getVaultSettings());
	const lockOnSleepRef = useRef(settings.lockOnSleep);
	useEffect(() => {
		lockOnSleepRef.current = settings.lockOnSleep;
	}, [settings.lockOnSleep]);

	const updateSettings = useCallback((partial: Partial<VaultSettings>) => {
		const updated = saveVaultSettings(partial);
		setSettings(updated);

		// Immediately sync to Bun backend bridge so tray and close handlers reflect changes
		fetch("http://localhost:48920/api/settings", {
			method: "POST",
			headers: getBridgeAuthHeaders({ "Content-Type": "application/json" }),
			body: JSON.stringify(updated),
		}).catch(() => {});
	}, []);

	// Sync settings with backend on startup
	useEffect(() => {
		const localSettings = getVaultSettings();
		const hasSavedLocal = typeof localStorage !== "undefined" && localStorage.getItem("safevault_user_settings") !== null;

		fetch("http://localhost:48920/api/settings", {
			headers: getBridgeAuthHeaders(),
		})
			.then((res) => res.json())
			.then((data) => {
				if (data?.success && data?.settings) {
					if (hasSavedLocal) {
						// Local settings are user-configured; ensure backend is synchronized with them
						fetch("http://localhost:48920/api/settings", {
							method: "POST",
							headers: getBridgeAuthHeaders({ "Content-Type": "application/json" }),
							body: JSON.stringify(localSettings),
						}).catch(() => {});
					} else {
						// First-time launch or local storage empty: adopt backend settings
						const merged = saveVaultSettings(data.settings);
						setSettings(merged);
					}
				}
			})
			.catch(() => {});
	}, []);

	// Modals & Panels
	const [isGeneratorOpen, setIsGeneratorOpen] = useState(false);
	const [isEditModalOpen, setIsEditModalOpen] = useState(false);
	const [editingItem, setEditingItem] = useState<VaultItem | null>(null);
	const [defaultEditType, setDefaultEditType] = useState<VaultItemType>("password");
	const [defaultEditSubtype, setDefaultEditSubtype] = useState<CardSubtype | undefined>(undefined);
	const [isCategoryLocked, setIsCategoryLocked] = useState(false);
	const [initialEditValues, setInitialEditValues] = useState<Partial<VaultItem> | undefined>(undefined);

	const [isOcrModalOpen, setIsOcrModalOpen] = useState(false);

	const clearToastTimer = useCallback(() => {
		if (toastTimerRef.current) {
			clearTimeout(toastTimerRef.current);
			toastTimerRef.current = null;
		}
	}, []);

	const dismissToast = useCallback(() => {
		clearToastTimer();
		setToast(null);
	}, [clearToastTimer]);

	const scheduleToastDismiss = useCallback((durationMs: number) => {
		clearToastTimer();
		toastTimerRef.current = setTimeout(() => {
			setToast(null);
			toastTimerRef.current = null;
		}, durationMs);
	}, [clearToastTimer]);

	const showToast = useCallback((message: string, type: ToastType = "success", action?: { label: string; onClick: () => void }) => {
		const duration = action ? 6000 : 3500;
		toastDurationRef.current = duration;
		setToast({ message, type, action });
		scheduleToastDismiss(duration);
	}, [scheduleToastDismiss]);

	const pauseToast = useCallback(() => {
		clearToastTimer();
	}, [clearToastTimer]);

	const resumeToast = useCallback(() => {
		scheduleToastDismiss(Math.min(toastDurationRef.current, 2500));
	}, [scheduleToastDismiss]);

	useEffect(() => {
		return () => {
			clearToastTimer();
			if (clipboardIntervalRef.current) clearInterval(clipboardIntervalRef.current);
		};
	}, [clearToastTimer]);

	// Initial check on mount
	useEffect(() => {
		const configured = vaultBackend.isConfigured();
		setIsConfigured(configured);
		setIsUnlocked(vaultBackend.getUnlockStatus());
	}, []);

	// Ingest items captured/saved by the browser extension into the local encrypted vault
	const ingestPendingItems = useCallback(async (pendingItems: VaultItem[]) => {
		if (!vaultBackend.getUnlockStatus() || !Array.isArray(pendingItems) || pendingItems.length === 0) {
			return;
		}

		try {
			const ackIds: string[] = [];
			for (const item of pendingItems) {
				await vaultBackend.saveItem(item);
				ackIds.push(item.id);
			}

			if (ackIds.length > 0) {
				await fetch("http://localhost:48920/api/ack-pending", {
					method: "POST",
					headers: getBridgeAuthHeaders({ "Content-Type": "application/json" }),
					body: JSON.stringify({ ids: ackIds }),
				}).catch(() => {});

				// Refresh view with newly saved secrets
				const fetchedAll = vaultBackend.getItems("", "all");
				setAllItems(fetchedAll);

				let fetched = vaultBackend.getItems(searchQuery, "all");
				if (activeCategory === "favorites") fetched = fetched.filter((i) => i.favorite);
				else if (activeCategory === "passwords") fetched = fetched.filter((i) => i.type === "password");
				else if (activeCategory === "notes") fetched = fetched.filter((i) => i.type === "note");
				else if (activeCategory === "personal_info") fetched = fetched.filter((i) => i.type === "personal_info");
				else if (activeCategory === "credit_cards") fetched = fetched.filter((i) => i.type === "card" && i.subtype === "credit_card");
				else if (activeCategory === "ids") fetched = fetched.filter((i) => i.type === "card" && i.subtype !== "credit_card");
				else if (activeCategory === "totp") fetched = fetched.filter((i) => i.type === "totp");
				else if (activeCategory === "env_files") fetched = fetched.filter((i) => i.type === "env");
				setItems(fetched);

				if (ackIds.length === 1) {
					const first = pendingItems[0];
					showToast(`Saved "${first.title || (first as any).username || "Login"}" from browser`, "success");
				} else {
					showToast(`Imported ${ackIds.length} logins captured from browser`, "success");
				}
			}
		} catch (err) {
			console.error("Failed to ingest pending items:", err);
		}
	}, [activeCategory, searchQuery, showToast]);

	// Extension syncing helper
	const syncExtension = useCallback((unlocked: boolean, vaultItems: VaultItem[] = []) => {
		try {
			fetch("http://localhost:48920/api/sync", {
				method: "POST",
				headers: getBridgeAuthHeaders({ "Content-Type": "application/json" }),
				body: JSON.stringify({ unlocked, items: vaultItems }),
			})
				.then((res) => res.json())
				.then((data) => {
					if (data && Array.isArray(data.pendingItems) && data.pendingItems.length > 0 && vaultBackend.getUnlockStatus()) {
						ingestPendingItems(data.pendingItems);
					}
				})
				.catch(() => {});
		} catch {}
	}, [ingestPendingItems]);

	const refreshItems = useCallback(() => {
		if (!vaultBackend.getUnlockStatus()) {
			setItems([]);
			setAllItems([]);
			setTrashedItems([]);
			syncExtension(false, []);
			return;
		}

		try {
			const fetchedAll = vaultBackend.getItems("", "all");
			const fetchedTrash = vaultBackend.getItems("", "trash");
			setAllItems(fetchedAll);
			setTrashedItems(fetchedTrash);
			syncExtension(true, fetchedAll);

			let fetched: VaultItem[];
			if (activeCategory === "trash") {
				fetched = vaultBackend.getItems(searchQuery, "trash");
			} else {
				fetched = vaultBackend.getItems(searchQuery, "all");
				if (activeCategory === "favorites") {
					fetched = fetched.filter((i) => i.favorite);
				} else if (activeCategory === "passwords") {
					fetched = fetched.filter((i) => i.type === "password");
				} else if (activeCategory === "notes") {
					fetched = fetched.filter((i) => i.type === "note");
				} else if (activeCategory === "personal_info") {
					fetched = fetched.filter((i) => i.type === "personal_info");
				} else if (activeCategory === "credit_cards") {
					fetched = fetched.filter((i) => i.type === "card" && i.subtype === "credit_card");
				} else if (activeCategory === "ids") {
					fetched = fetched.filter((i) => i.type === "card" && i.subtype !== "credit_card");
				} else if (activeCategory === "totp") {
					fetched = fetched.filter((i) => i.type === "totp");
				} else if (activeCategory === "env_files") {
					fetched = fetched.filter((i) => i.type === "env");
				}
			}

			setItems(fetched);

			if (fetched.length > 0) {
				if (!selectedItemId || !fetched.some((i) => i.id === selectedItemId)) {
					setSelectedItemId(fetched[0].id);
				}
			} else {
				setSelectedItemId(null);
			}
		} catch (err) {
			console.error("Failed to fetch items:", err);
		}
	}, [activeCategory, searchQuery, selectedItemId, syncExtension]);

	useEffect(() => {
		if (isUnlocked) {
			refreshItems();
		}
	}, [isUnlocked, activeCategory, searchQuery, refreshItems]);

	// Actions
	const lock = useCallback(() => {
		vaultBackend.lockVault();
		setIsUnlocked(false);
		setItems([]);
		setAllItems([]);
		setSelectedItemId(null);
		syncExtension(false, []);

		if (settings.wipeClipboardOnLock && typeof navigator !== "undefined" && navigator.clipboard) {
			try {
				navigator.clipboard.writeText("").catch(() => {});
			} catch {}
		}

		showToast("Vault locked", "lock");
	}, [settings.wipeClipboardOnLock, showToast, syncExtension]);

	// Live SSE connection to ingest items saved by browser extension in real time & handle remote lock
	useEffect(() => {
		if (!isUnlocked) return;

		let eventSource: EventSource | null = null;
		let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

		let cancelled = false;

		async function connectSSE() {
			try {
				const ticketRes = await fetch("http://localhost:48920/api/events-ticket", {
					method: "POST",
					headers: getBridgeAuthHeaders(),
				});
				if (!ticketRes.ok || cancelled) {
					scheduleReconnect();
					return;
				}
				const ticketData = await ticketRes.json();
				if (!ticketData?.ticket || cancelled) {
					scheduleReconnect();
					return;
				}

				eventSource = new EventSource(`http://localhost:48920/api/events?ticket=${encodeURIComponent(ticketData.ticket)}`);
				eventSource.onmessage = (event) => {
					try {
						const data = JSON.parse(event.data);
						if (data && data.type === "ITEM_SAVED" && data.item) {
							ingestPendingItems([data.item]);
						} else if (data && data.type === "VAULT_LOCKED") {
							lock();
						} else if (data && data.type === "SYSTEM_SLEEP") {
							if (lockOnSleepRef.current) {
								lock();
							}
						}
					} catch (err) {
						console.error("Failed to parse SSE event:", err);
					}
				};
				eventSource.onerror = () => {
					if (eventSource) {
						eventSource.close();
						eventSource = null;
					}
					scheduleReconnect();
				};
			} catch (e) {
				console.error("SSE connection failed:", e);
				scheduleReconnect();
			}
		}

		function scheduleReconnect() {
			if (!cancelled && !reconnectTimer) {
				reconnectTimer = setTimeout(() => {
					reconnectTimer = null;
					if (!cancelled && vaultBackend.getUnlockStatus()) {
						connectSSE();
					}
				}, 5000);
			}
		}

		connectSSE();

		return () => {
			cancelled = true;
			if (eventSource) {
				eventSource.close();
			}
			if (reconnectTimer) {
				clearTimeout(reconnectTimer);
			}
		};
	}, [isUnlocked, ingestPendingItems, lock]);

	// Inactivity-based auto-lock tracking
	useEffect(() => {
		if (!isUnlocked || settings.autoLockTimeout === "never") return;

		const timeoutMinutes = parseInt(settings.autoLockTimeout, 10);
		if (isNaN(timeoutMinutes) || timeoutMinutes <= 0) return;

		const timeoutMs = timeoutMinutes * 60 * 1000;
		let lastActivityTime = Date.now();

		const recordActivity = () => {
			lastActivityTime = Date.now();
		};

		const events = ["mousedown", "mousemove", "keydown", "scroll", "touchstart"];
		events.forEach((evt) => window.addEventListener(evt, recordActivity, { passive: true }));

		const intervalId = setInterval(() => {
			if (Date.now() - lastActivityTime >= timeoutMs) {
				lock();
			}
		}, 10000);

		return () => {
			clearInterval(intervalId);
			events.forEach((evt) => window.removeEventListener(evt, recordActivity));
		};
	}, [isUnlocked, settings.autoLockTimeout, lock]);

	// Lock on Window Blur and auto-refresh on window focus
	useEffect(() => {
		if (!isUnlocked) return;

		const handleBlur = () => {
			if (settings.lockOnWindowBlur) {
				lock();
			}
		};

		const handleVisibilityChange = () => {
			if (document.visibilityState === "visible") {
				refreshItems();
			}
		};

		window.addEventListener("blur", handleBlur);
		document.addEventListener("visibilitychange", handleVisibilityChange);

		return () => {
			window.removeEventListener("blur", handleBlur);
			document.removeEventListener("visibilitychange", handleVisibilityChange);
		};
	}, [isUnlocked, settings.lockOnWindowBlur, lock, refreshItems]);

	const unlock = async (masterPassword: string): Promise<boolean> => {
		try {
			const success = await vaultBackend.unlockVault(masterPassword);
			if (success) {
				setIsConfigured(true);
				setIsUnlocked(true);
				const fetchedAll = vaultBackend.getItems("", "all");
				setAllItems(fetchedAll);
				setItems(fetchedAll);
				syncExtension(true, fetchedAll);

				// Navigate to user's configured landing view if starting up
				if (settings.defaultLandingView && settings.defaultLandingView !== "all") {
					setActiveCategory(settings.defaultLandingView as NavCategory);
				}

				showToast("Vault unlocked", "success");

				// Ingest any credentials queued while vault was locked
				fetch("http://localhost:48920/api/pending-items", {
					headers: getBridgeAuthHeaders(),
				})
					.then((r) => r.json())
					.then((data) => {
						if (data && data.success && Array.isArray(data.items) && data.items.length > 0) {
							ingestPendingItems(data.items);
						}
					})
					.catch(() => {});

				return true;
			}
			return false;
		} catch (err: any) {
			throw new Error(err.message || "Failed to unlock vault");
		}
	};

	const saveItem = async (
		item: VaultItem,
		customToastMsg?: string,
		customToastType?: ToastType
	) => {
		try {
			const isExisting = items.some((i) => i.id === item.id);
			const saved = await vaultBackend.saveItem(item);
			refreshItems();
			setSelectedItemId(saved.id);

			if (customToastMsg) {
				showToast(customToastMsg, customToastType || "success");
			} else if (isExisting) {
				showToast(`Saved "${saved.title}"`, "success");
			} else {
				showToast(`Added "${saved.title}"`, "success");
			}

			setIsEditModalOpen(false);
			setEditingItem(null);
			return saved;
		} catch (err: any) {
			showToast(`Error: ${err.message}`, "warning");
			throw err;
		}
	};

	const deleteItem = async (id: string) => {
		try {
			const itemToDelete = items.find((i) => i.id === id) || allItems.find((i) => i.id === id);
			if (!itemToDelete) return;
			await vaultBackend.softDeleteItem(id);
			if (selectedItemId === id) {
				setSelectedItemId(null);
			}
			refreshItems();
			showToast(`Moved "${itemToDelete.title || "Item"}" to Trash`, "delete", {
				label: "Undo",
				onClick: async () => {
					await vaultBackend.restoreItem(itemToDelete.id);
					refreshItems();
					setSelectedItemId(itemToDelete.id);
					showToast(`Restored "${itemToDelete.title}"`, "success");
				},
			});
		} catch (err: any) {
			showToast(`Error: ${err.message}`, "warning");
		}
	};

	const restoreItem = async (id: string) => {
		try {
			const restored = await vaultBackend.restoreItem(id);
			if (!restored) return;
			refreshItems();
			showToast(`Restored "${restored.title}"`, "success");
		} catch (err: any) {
			showToast(`Error: ${err.message}`, "warning");
		}
	};

	const permanentlyDeleteItem = async (id: string) => {
		try {
			const target = trashedItems.find((i) => i.id === id);
			await vaultBackend.deleteItem(id);
			if (selectedItemId === id) setSelectedItemId(null);
			refreshItems();
			showToast(`Permanently deleted "${target?.title || "Item"}"`, "delete");
		} catch (err: any) {
			showToast(`Error: ${err.message}`, "warning");
		}
	};

	const emptyTrash = async () => {
		try {
			const count = await vaultBackend.emptyTrash();
			setSelectedItemId(null);
			refreshItems();
			showToast(`Emptied ${count} ${count === 1 ? "item" : "items"} from Trash`, "delete");
		} catch (err: any) {
			showToast(`Error: ${err.message}`, "warning");
		}
	};

	const bulkDeleteItems = async (ids: string[]) => {
		try {
			const count = await vaultBackend.bulkSoftDelete(ids);
			if (selectedItemId && ids.includes(selectedItemId)) setSelectedItemId(null);
			refreshItems();
			showToast(`Moved ${count} ${count === 1 ? "item" : "items"} to Trash`, "delete", {
				label: "Undo",
				onClick: async () => {
					for (const id of ids) {
						await vaultBackend.restoreItem(id);
					}
					refreshItems();
					showToast(`Restored ${count} ${count === 1 ? "item" : "items"}`, "success");
				},
			});
		} catch (err: any) {
			showToast(`Error: ${err.message}`, "warning");
		}
	};

	const bulkToggleFavorite = async (ids: string[], favorite: boolean) => {
		try {
			const count = await vaultBackend.bulkUpdateFavorite(ids, favorite);
			refreshItems();
			showToast(
				favorite ? `Favorited ${count} items` : `Removed ${count} items from favorites`,
				favorite ? "favorite" : "unfavorite"
			);
		} catch (err: any) {
			showToast(`Error: ${err.message}`, "warning");
		}
	};

	const bulkAddTag = async (ids: string[], tag: string) => {
		try {
			const count = await vaultBackend.bulkAddTag(ids, tag);
			refreshItems();
			showToast(`Tagged ${count} ${count === 1 ? "item" : "items"} with #${tag.trim()}`, "success");
		} catch (err: any) {
			showToast(`Error: ${err.message}`, "warning");
		}
	};

	const mergeImportedItems = async (incoming: VaultItem[]) => {
		const res = await vaultBackend.mergeItems(incoming);
		refreshItems();
		return res;
	};

	const toggleFavorite = async (id: string) => {
		const target = items.find((i) => i.id === id) || allItems.find((i) => i.id === id);
		if (!target) return;

		const nextFav = !target.favorite;
		const updated = { ...target, favorite: nextFav };

		const msg = nextFav ? `Added to favorites` : `Removed from favorites`;
		const tType: ToastType = nextFav ? "favorite" : "unfavorite";

		await saveItem(updated, msg, tType);
	};

	const clearClipboardNow = useCallback(async () => {
		if (clipboardIntervalRef.current) {
			clearInterval(clipboardIntervalRef.current);
			clipboardIntervalRef.current = null;
		}
		setClipboardCountdown(0);
		if (typeof navigator !== "undefined" && navigator.clipboard) {
			try {
				await navigator.clipboard.writeText("");
			} catch {}
		}
		showToast("Clipboard cleared", "info");
	}, [showToast]);

	const copySecret = async (text: string, label = "Secret") => {
		if (!text) return;
		const timeout = settings.clipboardTimeout || 30;
		await vaultBackend.copySecret(text, timeout);
		setClipboardCountdown(timeout);
		if (clipboardIntervalRef.current) clearInterval(clipboardIntervalRef.current);
		clipboardIntervalRef.current = setInterval(() => {
			setClipboardCountdown((prev) => {
				if (prev <= 1) {
					if (clipboardIntervalRef.current) {
						clearInterval(clipboardIntervalRef.current);
						clipboardIntervalRef.current = null;
					}
					return 0;
				}
				return prev - 1;
			});
		}, 1000);
		showToast(`Copied ${label} (clears in ${timeout}s)`, "copy");
	};

	// Open create modal contextualized to active category if specific
	const openCreateModal = () => {
		setEditingItem(null);
		setInitialEditValues(undefined);

		if (activeCategory === "passwords") {
			setDefaultEditType("password");
			setDefaultEditSubtype(undefined);
			setIsCategoryLocked(true);
		} else if (activeCategory === "notes") {
			setDefaultEditType("note");
			setDefaultEditSubtype(undefined);
			setIsCategoryLocked(true);
		} else if (activeCategory === "personal_info") {
			setDefaultEditType("personal_info");
			setDefaultEditSubtype(undefined);
			setIsCategoryLocked(true);
		} else if (activeCategory === "credit_cards") {
			setDefaultEditType("card");
			setDefaultEditSubtype("credit_card");
			setIsCategoryLocked(true);
		} else if (activeCategory === "ids") {
			setDefaultEditType("card");
			setDefaultEditSubtype("passport");
			setIsCategoryLocked(true);
		} else if (activeCategory === "totp") {
			setDefaultEditType("totp");
			setDefaultEditSubtype(undefined);
			setIsCategoryLocked(true);
		} else if (activeCategory === "env_files") {
			setDefaultEditType("env");
			setDefaultEditSubtype(undefined);
			setIsCategoryLocked(true);
		} else {
			// All Items or Favorites or Dashboard -> full picker allowed
			setDefaultEditType("password");
			setDefaultEditSubtype(undefined);
			setIsCategoryLocked(false);
		}

		setIsEditModalOpen(true);
	};

	const openCreateWithDefaults = (type: VaultItemType, initialValues?: Partial<VaultItem>) => {
		setEditingItem(null);
		setDefaultEditType(type);
		setDefaultEditSubtype(initialValues && (initialValues as any).subtype ? (initialValues as any).subtype : undefined);
		setIsCategoryLocked(true);
		setInitialEditValues(initialValues);
		setIsEditModalOpen(true);
	};

	const openEditModal = (item: VaultItem) => {
		setEditingItem(item);
		setInitialEditValues(undefined);
		setIsCategoryLocked(false);
		setIsEditModalOpen(true);
	};

	const selectedItem = items.find((i) => i.id === selectedItemId) || null;

	return {
		isConfigured,
		isUnlocked,
		items,
		allItems,
		trashedItems,
		activeCategory,
		setActiveCategory,
		selectedItemId,
		setSelectedItemId,
		selectedItem,
		searchQuery,
		setSearchQuery,
		toast,
		showToast,
		dismissToast,
		pauseToast,
		resumeToast,
		clipboardCountdown,
		clearClipboardNow,
		// Modals state
		isGeneratorOpen,
		setIsGeneratorOpen,
		isEditModalOpen,
		setIsEditModalOpen,
		editingItem,
		defaultEditType,
		defaultEditSubtype,
		isCategoryLocked,
		initialEditValues,
		isOcrModalOpen,
		setIsOcrModalOpen,
		isSettingsModalOpen: activeCategory === "settings",
		setIsSettingsModalOpen: (open: boolean) => setActiveCategory(open ? "settings" : "all"),
		// Settings state & actions
		settings,
		updateSettings,
		openSettings: () => setActiveCategory("settings"),
		// Operations
		unlock,
		lock,
		saveItem,
		deleteItem,
		restoreItem,
		permanentlyDeleteItem,
		emptyTrash,
		bulkDeleteItems,
		bulkToggleFavorite,
		bulkAddTag,
		mergeImportedItems,
		toggleFavorite,
		copySecret,
		openCreateModal,
		openCreateWithDefaults,
		openEditModal,
		refreshItems,
	};
}
