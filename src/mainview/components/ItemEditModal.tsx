import React, { useState, useEffect, useRef } from "react";
import { X, Save, KeyRound, CreditCard, Smartphone, FileText, User, RefreshCw, Code2, Plus, Trash2, Upload, FileUp, Eye, EyeOff } from "lucide-react";
import type { VaultItem, VaultItemType, CardSubtype, PersonalInfoVaultItem, CustomField } from "../../bun/types";
import { evaluatePasswordStrength, generatePassword } from "../../bun/crypto/vaultCrypto";
import { POPULAR_COUNTRIES, getStatesForCountry, getCitiesForState } from "../data/locations";
import { VaultItemIcon } from "./VaultItemIcon";

function calculateAgeFromDob(dobStr: string): string {
	if (!dobStr) return "";
	const birth = new Date(dobStr);
	if (isNaN(birth.getTime())) return "";
	const today = new Date();
	let years = today.getFullYear() - birth.getFullYear();
	const monthDiff = today.getMonth() - birth.getMonth();
	if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
		years--;
	}
	return years >= 0 ? String(years) : "";
}

function isFutureDate(dateStr: string): boolean {
	if (!dateStr) return false;
	const d = new Date(dateStr);
	if (isNaN(d.getTime())) return false;
	const today = new Date();
	today.setHours(23, 59, 59, 999);
	return d.getTime() > today.getTime();
}

interface ItemEditModalProps {
	isOpen: boolean;
	item: VaultItem | null;
	defaultType?: VaultItemType;
	defaultSubtype?: CardSubtype;
	isCategoryLocked?: boolean;
	initialValues?: Partial<VaultItem>;
	onClose: () => void;
	onSave: (item: VaultItem) => Promise<void>;
}

export const ItemEditModal: React.FC<ItemEditModalProps> = ({
	isOpen,
	item,
	defaultType = "password",
	defaultSubtype,
	isCategoryLocked = false,
	initialValues,
	onClose,
	onSave,
}) => {
	const [type, setType] = useState<VaultItemType>(defaultType);
	const [title, setTitle] = useState("");
	const [titleError, setTitleError] = useState("");
	const [tagsStr, setTagsStr] = useState("");
	const [favorite, setFavorite] = useState(false);
	const [notes, setNotes] = useState("");
	const [customFields, setCustomFields] = useState<CustomField[]>([]);
	const [recoveryCodesStr, setRecoveryCodesStr] = useState("");
	const [isDirty, setIsDirty] = useState(false);
	const [confirmDiscard, setConfirmDiscard] = useState(false);
	const [showPasswordInput, setShowPasswordInput] = useState(false);

	// Password fields
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [url, setUrl] = useState("");
	const [inlineTotpSecret, setInlineTotpSecret] = useState("");

	// Card fields
	const [subtype, setSubtype] = useState<CardSubtype>(defaultSubtype || "passport");
	const [cardholderName, setCardholderName] = useState("");
	const [cardNumber, setCardNumber] = useState("");
	const [expirationDate, setExpirationDate] = useState("");
	const [issueDate, setIssueDate] = useState("");
	const [country, setCountry] = useState("");
	const [pin, setPin] = useState("");
	const [cvv, setCvv] = useState("");
	const [nin, setNin] = useState("");

	// TOTP fields
	const [issuer, setIssuer] = useState("");
	const [accountName, setAccountName] = useState("");
	const [secret, setSecret] = useState("");

	// Note field
	const [content, setContent] = useState("");

	// Env File fields
	const [project, setProject] = useState("");
	const [environment, setEnvironment] = useState("Development");
	const [envContent, setEnvContent] = useState("");
	const [isDraggingEnvFile, setIsDraggingEnvFile] = useState(false);
	const envFileInputRef = useRef<HTMLInputElement | null>(null);

	const handleEnvFileRead = (file: File) => {
		if (!file) return;
		const reader = new FileReader();
		reader.onload = (e) => {
			const text = e.target?.result;
			if (typeof text === "string") {
				setEnvContent(text);
				if (!title.trim()) {
					setTitle(file.name === ".env" ? "Environment Variables (.env)" : file.name);
				}
				if (!project.trim() && file.name !== ".env") {
					setProject(file.name.replace(/\.[^/.]+$/, ""));
				}
			}
		};
		reader.readAsText(file);
	};

	// Personal Info fields
	const [firstName, setFirstName] = useState("");
	const [lastName, setLastName] = useState("");
	const [fullName, setFullName] = useState("");
	const [firstNameArabic, setFirstNameArabic] = useState("");
	const [lastNameArabic, setLastNameArabic] = useState("");
	const [fullNameArabic, setFullNameArabic] = useState("");
	const [birthDate, setBirthDate] = useState("");
	const [birthDateError, setBirthDateError] = useState("");
	const [gender, setGender] = useState("");
	const [age, setAge] = useState("");
	const [nationalId, setNationalId] = useState("");
	const [ninError, setNinError] = useState("");
	const [phone, setPhone] = useState("");
	const [email, setEmail] = useState("");
	const [extraPhones, setExtraPhones] = useState<{ label?: string; phone: string }[]>([]);
	const [extraEmails, setExtraEmails] = useState<{ label?: string; email: string }[]>([]);
	const [addressLine1, setAddressLine1] = useState("");
	const [addressLine2, setAddressLine2] = useState("");
	const [city, setCity] = useState("");
	const [stateProvince, setStateProvince] = useState("");
	const [postalCode, setPostalCode] = useState("");
	const [customCountry, setCustomCountry] = useState(false);
	const [customState, setCustomState] = useState(false);
	const [customCity, setCustomCity] = useState(false);

	useEffect(() => {
		setBirthDateError("");
		setNinError("");
		setTitleError("");
		setIsDirty(false);
		setConfirmDiscard(false);
		setShowPasswordInput(false);
		if (item) {
			setType(item.type);
			setTitle(item.title);
			setTagsStr(item.tags.join(", "));
			setFavorite(item.favorite);
			setNotes(item.notes || "");
			setCustomFields(item.customFields ? item.customFields.map((f) => ({ ...f })) : []);
			setRecoveryCodesStr(
				item.recoveryCodes ? item.recoveryCodes.map((c) => c.code).join("\n") : ""
			);

			if (item.type === "password") {
				setUsername(item.username || "");
				setPassword(item.password || "");
				setUrl(item.url || "");
				setInlineTotpSecret(item.totpSecret || "");
			} else if (item.type === "card") {
				setSubtype(item.subtype || "passport");
				setCardholderName(item.cardholderName || "");
				setCardNumber(item.number || "");
				setExpirationDate(item.expirationDate || "");
				setIssueDate(item.issueDate || "");
				setCountry(item.country || "");
				setPin(item.pin || "");
				setCvv(item.cvv || (item.subtype === "credit_card" ? item.pin || "" : ""));
				setNin(item.nin || (item.subtype !== "credit_card" ? item.pin || "" : ""));
			} else if (item.type === "totp") {
				setIssuer(item.issuer || "");
				setAccountName(item.accountName || "");
				setSecret(item.secret || "");
			} else if (item.type === "note") {
				setContent(item.content || "");
			} else if (item.type === "env") {
				setProject(item.project || "");
				setEnvironment(item.environment || "Development");
				setEnvContent(item.content || "");
			} else if (item.type === "personal_info") {
				const p = item as PersonalInfoVaultItem;
				setFirstName(p.firstName || "");
				setLastName(p.lastName || "");
				setFullName(p.fullName || "");
				setFirstNameArabic(p.firstNameArabic || "");
				setLastNameArabic(p.lastNameArabic || "");
				setFullNameArabic(p.fullNameArabic || "");
				setBirthDate(p.birthDate || "");
				setGender(p.gender || "");
				setAge(p.age ? String(p.age) : (p.birthDate ? calculateAgeFromDob(p.birthDate) : ""));
				setNationalId(p.nationalId || "");
				setNin(p.nin || (p.nationalId && /^\d{18}$/.test(p.nationalId) ? p.nationalId : ""));
				setPhone(p.phone || "");
				setEmail(p.email || "");
				setExtraPhones(p.extraPhones ? [...p.extraPhones] : []);
				setExtraEmails(p.extraEmails ? [...p.extraEmails] : []);
				setAddressLine1(p.addressLine1 || "");
				setAddressLine2(p.addressLine2 || "");
				setCity(p.city || "");
				setStateProvince(p.stateProvince || "");
				setPostalCode(p.postalCode || "");
				setCountry(p.country || "");
			}
		} else {
			const initType = (initialValues?.type as VaultItemType) || defaultType;
			setType(initType);
			setTitle(initialValues?.title || "");
			setTagsStr(initialValues?.tags?.join(", ") || "");
			setFavorite(initialValues?.favorite || false);
			setNotes(initialValues?.notes || "");

			const pInit = initialValues as any;
			setUsername(pInit?.username || "");
			setPassword(pInit?.password || generatePassword({ length: 20 }));
			setUrl(pInit?.url || "");
			setInlineTotpSecret(pInit?.totpSecret || "");
			setCustomFields([]);
			setRecoveryCodesStr("");

			setSubtype(pInit?.subtype || defaultSubtype || (initType === "card" ? "credit_card" : "passport"));
			setCardholderName(pInit?.cardholderName || "");
			setCardNumber(pInit?.number || "");
			setExpirationDate(pInit?.expirationDate || "");
			setIssueDate(pInit?.issueDate || "");
			setCountry(pInit?.country || "");
			setPin(pInit?.pin || "");
			setCvv(pInit?.cvv || "");
			setNin(pInit?.nin || "");

			setIssuer(pInit?.issuer || "");
			setAccountName(pInit?.accountName || "");
			setSecret(pInit?.secret || "");

			setContent(pInit?.content || "");

			setProject(pInit?.project || "");
			setEnvironment(pInit?.environment || "Development");
			setEnvContent(pInit?.content || "");

			setFirstName(pInit?.firstName || "");
			setLastName(pInit?.lastName || "");
			setFullName(pInit?.fullName || "");
			setFirstNameArabic(pInit?.firstNameArabic || "");
			setLastNameArabic(pInit?.lastNameArabic || "");
			setFullNameArabic(pInit?.fullNameArabic || "");
			setBirthDate(pInit?.birthDate || "");
			setGender(pInit?.gender || "");
			setAge(pInit?.age ? String(pInit.age) : (pInit?.birthDate ? calculateAgeFromDob(pInit.birthDate) : ""));
			setNationalId(pInit?.nationalId || "");
			setNin(pInit?.nin || (pInit?.nationalId && /^\d{18}$/.test(pInit.nationalId) ? pInit.nationalId : ""));
			setPhone(pInit?.phone || "");
			setEmail(pInit?.email || "");
			setExtraPhones(pInit?.extraPhones ? [...pInit.extraPhones] : []);
			setExtraEmails(pInit?.extraEmails ? [...pInit.extraEmails] : []);
			setAddressLine1(pInit?.addressLine1 || "");
			setAddressLine2(pInit?.addressLine2 || "");
			setCity(pInit?.city || "");
			setStateProvince(pInit?.stateProvince || "");
			setPostalCode(pInit?.postalCode || "");
			setCountry(pInit?.country || "");
		}
	}, [item, defaultType, defaultSubtype, initialValues, isOpen]);

	const requestClose = () => {
		if (isDirty && !confirmDiscard) {
			setConfirmDiscard(true);
			return;
		}
		setConfirmDiscard(false);
		onClose();
	};

	useEffect(() => {
		if (!isOpen) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				e.preventDefault();
				if (isDirty && !confirmDiscard) {
					setConfirmDiscard(true);
				} else {
					setConfirmDiscard(false);
					onClose();
				}
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isOpen, isDirty, confirmDiscard, onClose]);

	if (!isOpen) return null;

	const handleFormSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!title.trim()) {
			setTitleError("Title is required.");
			return;
		}
		setTitleError("");

		if (nin && nin.length !== 18) {
			setNinError("National Identification Number (NIN) must be exactly 18 digits.");
			return;
		}

		if (birthDate && isFutureDate(birthDate)) {
			setBirthDateError("Birth date cannot be in the future.");
			return;
		}

		const tags = tagsStr
			.split(",")
			.map((t) => t.trim())
			.filter(Boolean);

		const cleanedCustomFields = customFields
			.filter((f) => f.label.trim() || f.value.trim())
			.map((f) => ({ ...f, label: f.label.trim() || "Field" }));

		const existingUsedMap = new Map(
			(item?.recoveryCodes || []).map((c) => [c.code, c.used])
		);
		const parsedRecoveryCodes = recoveryCodesStr
			.split(/\r?\n/)
			.map((line) => line.trim())
			.filter(Boolean)
			.map((code) => ({ code, used: existingUsedMap.get(code) ?? false }));

		const now = Date.now();
		const baseItem = {
			id: item?.id || `item-${Date.now()}`,
			title: title.trim(),
			favorite,
			tags,
			notes,
			customFields: cleanedCustomFields.length > 0 ? cleanedCustomFields : undefined,
			recoveryCodes: parsedRecoveryCodes.length > 0 ? parsedRecoveryCodes : undefined,
			createdAt: item?.createdAt || now,
			updatedAt: now,
		};

		let payload: VaultItem;

		if (type === "password") {
			payload = {
				...baseItem,
				type: "password",
				username,
				password,
				url,
				totpSecret: inlineTotpSecret.trim() || undefined,
				totpPeriod: inlineTotpSecret.trim() ? 30 : undefined,
			};
		} else if (type === "card") {
			payload = {
				...baseItem,
				type: "card",
				subtype,
				cardholderName,
				number: cardNumber,
				expirationDate,
				issueDate,
				country,
				nin: subtype !== "credit_card" ? nin : undefined,
				pin: subtype !== "credit_card" ? nin : (pin || cvv),
				cvv: subtype === "credit_card" ? (cvv || pin) : undefined,
			};
		} else if (type === "totp") {
			payload = {
				...baseItem,
				type: "totp",
				issuer,
				accountName,
				secret,
				period: 30,
				digits: 6,
			};
		} else if (type === "note") {
			payload = {
				...baseItem,
				type: "note",
				content,
			};
		} else if (type === "env") {
			payload = {
				...baseItem,
				type: "env",
				project,
				environment,
				content: envContent,
			};
		} else {
			payload = {
				...baseItem,
				type: "personal_info",
				firstName,
				lastName,
				fullName: fullName || `${firstName} ${lastName}`.trim(),
				firstNameArabic: firstNameArabic || undefined,
				lastNameArabic: lastNameArabic || undefined,
				fullNameArabic: fullNameArabic || (firstNameArabic || lastNameArabic ? `${firstNameArabic} ${lastNameArabic}`.trim() : undefined),
				birthDate,
				gender,
				age: age ? parseInt(String(age), 10) || age : (birthDate ? calculateAgeFromDob(birthDate) : undefined),
				nationalId: nationalId || nin || undefined,
				nin: nin || undefined,
				phone,
				email,
				extraPhones: extraPhones.filter((p) => p.phone.trim().length > 0),
				extraEmails: extraEmails.filter((e) => e.email.trim().length > 0),
				addressLine1,
				addressLine2,
				city,
				stateProvince,
				postalCode,
				country,
			};
		}

		await onSave(payload);
	};

	const getModalBadgeTitle = () => {
		if (type === "password") return "New Password";
		if (type === "note") return "New Note";
		if (type === "personal_info") return "New Profile";
		if (type === "totp") return "New 2FA Code";
		if (type === "env") return "New .env File";
		if (type === "card") {
			if (subtype === "credit_card") return "New Payment Card";
			return "New ID / Passport";
		}
		return "New Item";
	};

	return (
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="item-edit-modal-title"
			onClick={(e) => {
				if (e.target === e.currentTarget) requestClose();
			}}
			className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 animate-fade-in select-none"
		>
			<div className="bg-[var(--surface)] border border-zinc-800 rounded-xl w-full max-w-lg shadow-2xl flex flex-col max-h-[90vh] text-zinc-200">
				<div className="p-5 border-b border-zinc-800 flex items-center justify-between">
					<div>
						<h2 id="item-edit-modal-title" className="text-base font-bold text-white tracking-wide">
							{item ? "Edit Item" : getModalBadgeTitle()}
						</h2>
					</div>
					<button
						type="button"
						onClick={requestClose}
						aria-label="Close editor"
						className="p-1.5 text-zinc-400 hover:text-white rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
					>
						<X className="w-4 h-4" />
					</button>
				</div>

				{confirmDiscard && (
					<div role="alert" className="px-5 py-2.5 bg-amber-950/50 border-b border-amber-800/60 flex items-center justify-between gap-3 text-xs">
						<span className="text-amber-200">You have unsaved changes. Discard them?</span>
						<div className="flex items-center gap-2 shrink-0">
							<button
								type="button"
								onClick={() => setConfirmDiscard(false)}
								className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium"
							>
								Keep Editing
							</button>
							<button
								type="button"
								onClick={() => {
									setConfirmDiscard(false);
									onClose();
								}}
								className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white font-semibold"
							>
								Discard
							</button>
						</div>
					</div>
				)}

				<form
					noValidate
					onSubmit={handleFormSubmit}
					onChange={() => {
						if (!isDirty) setIsDirty(true);
					}}
					className="p-5 overflow-y-auto space-y-4 flex-1 text-xs"
				>
					{/* Type Selector (only shown if not locked to a specific category) */}
					{!item && !isCategoryLocked && (
						<div>
							<label className="block text-slate-400 font-mono mb-1">Category</label>
							<div className="grid grid-cols-6 gap-1 p-1 bg-[#09090b] rounded-lg border border-slate-800">
								{[
									{ id: "password", label: "Password", icon: KeyRound },
									{ id: "card", label: "Card", icon: CreditCard },
									{ id: "totp", label: "2FA", icon: Smartphone },
									{ id: "note", label: "Note", icon: FileText },
									{ id: "personal_info", label: "Identity", icon: User },
									{ id: "env", label: ".env", icon: Code2 },
								].map((cat) => {
									const Icon = cat.icon;
									const active = type === cat.id;
									return (
										<button
											key={cat.id}
											type="button"
											onClick={() => setType(cat.id as VaultItemType)}
											className={`py-2 px-1 rounded flex flex-col items-center gap-1 font-medium transition-all ${
												active
													? "bg-[#1c1b1d] text-emerald-400 border border-slate-700 shadow"
													: "text-slate-500 hover:text-slate-300"
											}`}
										>
											<Icon className="w-3.5 h-3.5" />
											<span className="text-[9px] truncate">{cat.label}</span>
										</button>
									);
								})}
							</div>
						</div>
					)}

					{/* Title with live website icon preview */}
					<div>
						<div className="flex items-center justify-between mb-1">
							<label className="text-slate-400 font-mono text-xs">Title *</label>
							{type === "password" && (title.trim() || url.trim()) && (
								<div className="flex items-center gap-1.5 text-[11px] text-slate-400">
									<span>Icon Preview:</span>
									<div className="w-5 h-5 rounded bg-[#18181b] border border-slate-700/80 flex items-center justify-center p-0.5">
										<VaultItemIcon
											item={{
												id: "preview",
												type: "password",
												title,
												url,
												username: "",
												password: "",
												favorite: false,
												tags: [],
												createdAt: 0,
												updatedAt: 0,
											}}
											size="sm"
										/>
									</div>
								</div>
							)}
						</div>
						<input
							type="text"
							required
							aria-invalid={Boolean(titleError)}
							aria-describedby={titleError ? "item-title-error" : undefined}
							value={title}
							onChange={(e) => {
								setTitle(e.target.value);
								if (titleError && e.target.value.trim()) setTitleError("");
							}}
							placeholder={
								type === "password"
									? "e.g. GitHub, Google, Netflix, Amazon"
									: type === "card"
									? subtype === "credit_card"
										? "e.g. Visa"
										: "e.g. Passport"
									: type === "note"
									? "e.g. Recovery keys"
									: type === "env"
									? "e.g. Backend .env"
									: "e.g. Personal profile"
							}
							className={`w-full px-3 py-2 bg-[var(--background)] border rounded-lg text-white font-medium focus:outline-none ${
								titleError ? "border-rose-500 focus:border-rose-400" : "border-zinc-800 focus:border-emerald-500"
							}`}
						/>
						{titleError && (
							<p id="item-title-error" role="alert" className="text-[11px] text-rose-400 font-mono mt-1">
								{titleError}
							</p>
						)}
					</div>

					{/* TYPE 1: PASSWORD */}
					{type === "password" && (
						<>
							<div>
								<label className="block text-slate-400 font-mono mb-1">Username / Email</label>
								<input
									type="text"
									value={username}
									onChange={(e) => setUsername(e.target.value)}
									placeholder="user@example.com"
									className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
								/>
							</div>

							<div>
								<div className="flex justify-between items-center mb-1">
									<label className="text-zinc-400 font-mono">Password</label>
									<button
										type="button"
										onClick={() => {
											setPassword(generatePassword({ length: 20 }));
											setIsDirty(true);
										}}
										className="text-emerald-400 hover:underline text-[11px] flex items-center gap-1"
									>
										<RefreshCw className="w-3 h-3" />
										<span>Generate Random</span>
									</button>
								</div>
								<div className="relative">
									<input
										type={showPasswordInput ? "text" : "password"}
										value={password}
										onChange={(e) => setPassword(e.target.value)}
										className="w-full pl-3 pr-9 py-2 bg-[var(--background)] border border-zinc-800 rounded-lg text-emerald-400 font-mono font-bold focus:outline-none focus:border-emerald-500"
									/>
									<button
										type="button"
										onClick={() => setShowPasswordInput((v) => !v)}
										aria-label={showPasswordInput ? "Hide password" : "Show password"}
										className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-zinc-400 hover:text-white"
									>
										{showPasswordInput ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
									</button>
								</div>
								{password && (() => {
									const st = evaluatePasswordStrength(password);
									return (
										<div className="mt-1.5 space-y-1">
											<div className="flex justify-between text-[10px] font-mono">
												<span className="text-zinc-500 tnum">{st.bits} bits</span>
												<span className={st.color}>{st.label}</span>
											</div>
											<div className="grid grid-cols-4 gap-1 h-1">
												{[1, 2, 3, 4].map((seg) => (
													<div key={seg} className={`h-full rounded-full ${seg <= st.level ? st.bg : "bg-zinc-800"}`} />
												))}
											</div>
										</div>
									);
								})()}
							</div>

							<div>
								<label className="block text-zinc-400 font-mono mb-1">Website URL</label>
								<input
									type="url"
									value={url}
									onChange={(e) => setUrl(e.target.value)}
									placeholder="https://..."
									className="w-full px-3 py-2 bg-[var(--background)] border border-zinc-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
								/>
							</div>

							<div>
								<label className="block text-zinc-400 font-mono mb-1">Inline 2FA / TOTP Secret (Optional)</label>
								<input
									type="text"
									value={inlineTotpSecret}
									onChange={(e) => setInlineTotpSecret(e.target.value)}
									placeholder="Base32 secret (e.g. JBSWY3DPEHPK3PXP)"
									className="w-full px-3 py-2 bg-[var(--background)] border border-zinc-800 rounded-lg text-emerald-400 font-mono uppercase focus:outline-none focus:border-emerald-500"
								/>
							</div>
						</>
					)}

					{/* TYPE 2: CARD / ID */}
					{type === "card" && (
						<>
							{/* Subtype Selector */}
							<div>
								<label className="block text-slate-400 font-mono mb-1">Document / Card Type</label>
								{isCategoryLocked && defaultSubtype === "credit_card" ? (
									<div className="px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-emerald-400 font-mono font-semibold">
										Credit / Debit Payment Card
									</div>
								) : (
									<select
										value={subtype}
										onChange={(e) => setSubtype(e.target.value as CardSubtype)}
										className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
									>
										{defaultSubtype === "credit_card" ? (
											<option value="credit_card">Credit / Debit Card</option>
										) : (
											<>
												<option value="passport">Passport</option>
												<option value="id_card">National ID Card</option>
												<option value="drivers_license">Driver's License</option>
												<option value="credit_card">Credit / Debit Card</option>
												<option value="custom">Custom Identity Badge</option>
											</>
										)}
									</select>
								)}
							</div>

							<div>
								<label className="block text-slate-400 font-mono mb-1">
									{subtype === "credit_card" ? "Cardholder Name" : "Name on Document"}
								</label>
								<input
									type="text"
									value={cardholderName}
									onChange={(e) => setCardholderName(e.target.value)}
									placeholder="Cardholder Name"
									className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
								/>
							</div>

							<div>
								<label className="block text-slate-400 font-mono mb-1">
									{subtype === "credit_card" ? "Card Number (16 digits)" : "Document Number"}
								</label>
								<input
									type="text"
									value={cardNumber}
									onChange={(e) => setCardNumber(e.target.value)}
									placeholder={subtype === "credit_card" ? "4532 9012 8841 0092" : "P892104928"}
									className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
								/>
							</div>

							{/* Issuing Country (for ID/Passport/Licenses) */}
							{subtype !== "credit_card" && (
								<div>
									<label className="block text-slate-400 font-mono mb-1">Issuing Country</label>
									<select
										value={country}
										onChange={(e) => setCountry(e.target.value)}
										className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
									>
										<option value="">Select Country</option>
										{POPULAR_COUNTRIES.map((c) => (
											<option key={c} value={c}>{c}</option>
										))}
										{country && !POPULAR_COUNTRIES.includes(country) && (
											<option value={country}>{country}</option>
										)}
									</select>
								</div>
							)}

							<div className="grid grid-cols-2 gap-3">
								<div>
									<label className="block text-slate-400 font-mono mb-1">Expiration Date</label>
									<input
										type="date"
										value={expirationDate}
										onChange={(e) => setExpirationDate(e.target.value)}
										className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
									/>
								</div>
								{subtype === "credit_card" ? (
									<div>
										<label className="block text-slate-400 font-mono mb-1">
											CVV / CVC
										</label>
										<input
											type="text"
											value={cvv || pin}
											onChange={(e) => {
												setCvv(e.target.value);
												setPin(e.target.value);
											}}
											placeholder="884"
											className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
										/>
									</div>
								) : (
									<div>
										<div className="flex items-center justify-between mb-1">
											<label className="block text-slate-400 font-mono">
												NIN (18 Digits)
											</label>
											{nin ? (
												<span className={`text-[10px] font-mono font-bold ${nin.length === 18 ? "text-emerald-400" : "text-amber-400"}`}>
													{nin.length === 18 ? "✓ 18 digits" : `${nin.length}/18`}
												</span>
											) : (
												<span className="text-slate-500 text-[10px] font-mono">18 digits</span>
											)}
										</div>
										<input
											type="text"
											value={nin}
											onChange={(e) => {
												const cleaned = e.target.value.replace(/\D/g, "").slice(0, 18);
												setNin(cleaned);
												if (cleaned.length > 0 && cleaned.length !== 18) {
													setNinError("NIN must be exactly 18 digits.");
												} else {
													setNinError("");
												}
											}}
											placeholder="18-digit national number"
											maxLength={18}
											className={`w-full px-3 py-2 bg-[#09090b] border rounded-lg text-white font-mono tracking-wider focus:outline-none ${
												nin && nin.length !== 18 ? "border-amber-500/70 focus:border-amber-400" : nin && nin.length === 18 ? "border-emerald-500/70 focus:border-emerald-400" : "border-slate-800 focus:border-emerald-500"
											}`}
										/>
									</div>
								)}
							</div>
							{ninError && subtype !== "credit_card" && (
								<p className="text-[11px] text-amber-400 font-mono -mt-1">{ninError}</p>
							)}
						</>
					)}

					{/* TYPE 3: 2FA TOTP */}
					{type === "totp" && (
						<>
							<div>
								<label className="block text-slate-400 font-mono mb-1">Service Issuer</label>
								<input
									type="text"
									value={issuer}
									onChange={(e) => setIssuer(e.target.value)}
									placeholder="Amazon Web Services"
									className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-medium focus:outline-none focus:border-emerald-500"
								/>
							</div>
							<div>
								<label className="block text-slate-400 font-mono mb-1">Account Label</label>
								<input
									type="text"
									value={accountName}
									onChange={(e) => setAccountName(e.target.value)}
									placeholder="admin@cloud.io"
									className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-medium focus:outline-none focus:border-emerald-500"
								/>
							</div>
							<div>
								<label className="block text-slate-400 font-mono mb-1">Base32 Secret Key</label>
								<input
									type="text"
									value={secret}
									onChange={(e) => setSecret(e.target.value)}
									placeholder="JBSWY3DPEHPK3PXP"
									className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-emerald-400 font-mono font-bold focus:outline-none focus:border-emerald-500 uppercase"
								/>
							</div>
						</>
					)}

					{/* TYPE 4: NOTE */}
					{type === "note" && (
						<div>
							<label className="block text-slate-400 font-mono mb-1">Encrypted Note Content</label>
							<textarea
								rows={6}
								value={content}
								onChange={(e) => setContent(e.target.value)}
								placeholder="Enter secure emergency recovery keys..."
								className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
							/>
						</div>
					)}

					{/* TYPE 5: .ENV FILE */}
					{type === "env" && (
						<>
							{/* Hidden File Input */}
							<input
								type="file"
								ref={envFileInputRef}
								style={{ display: "none" }}
								accept=".env,text/plain,.txt"
								onChange={(e) => {
									if (e.target.files && e.target.files[0]) {
										handleEnvFileRead(e.target.files[0]);
									}
								}}
							/>

							{/* Drag & Drop File Zone */}
							<div
								onDragOver={(e) => {
									e.preventDefault();
									setIsDraggingEnvFile(true);
								}}
								onDragLeave={() => setIsDraggingEnvFile(false)}
								onDrop={(e) => {
									e.preventDefault();
									setIsDraggingEnvFile(false);
									if (e.dataTransfer.files && e.dataTransfer.files[0]) {
										handleEnvFileRead(e.dataTransfer.files[0]);
									}
								}}
								onClick={() => envFileInputRef.current?.click()}
								className={`p-4 border-2 border-dashed rounded-xl flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
									isDraggingEnvFile
										? "border-emerald-400 bg-emerald-950/30 text-emerald-300 shadow-lg"
										: "border-slate-800 hover:border-slate-700 bg-[#09090b]/50 text-slate-400 hover:text-slate-200"
								}`}
							>
								<FileUp className={`w-6 h-6 mb-1.5 ${isDraggingEnvFile ? "text-emerald-400 animate-bounce" : "text-slate-500"}`} />
								<p className="text-xs font-semibold text-white">
									Drag & drop your <span className="text-emerald-400 font-mono">.env</span> file here
								</p>
								<p className="text-[10px] text-slate-500 font-mono mt-0.5">
									or <span className="text-emerald-400 hover:underline">click to browse files</span> on your computer
								</p>
							</div>

							<div className="grid grid-cols-2 gap-3">
								<div>
									<label className="block text-slate-400 font-mono mb-1">Project Name</label>
									<input
										type="text"
										value={project}
										onChange={(e) => setProject(e.target.value)}
										placeholder="e.g. SafeVaultPro API"
										className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-medium focus:outline-none focus:border-emerald-500"
									/>
								</div>
								<div>
									<label className="block text-slate-400 font-mono mb-1">Environment Target</label>
									<select
										value={environment}
										onChange={(e) => setEnvironment(e.target.value)}
										className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
									>
										<option value="Development">Development</option>
										<option value="Staging">Staging</option>
										<option value="Production">Production</option>
										<option value="Testing">Testing</option>
										<option value="Custom">Custom</option>
									</select>
								</div>
							</div>

							<div>
								<div className="flex justify-between items-center mb-1">
									<label className="text-slate-400 font-mono">.env File Content (KEY=VALUE)</label>
									<button
										type="button"
										onClick={() => envFileInputRef.current?.click()}
										className="text-emerald-400 hover:underline text-[11px] font-mono flex items-center gap-1"
									>
										<Upload className="w-3 h-3" />
										<span>Import File</span>
									</button>
								</div>
								<textarea
									rows={8}
									value={envContent}
									onChange={(e) => setEnvContent(e.target.value)}
									placeholder={`PORT=8080\nNODE_ENV=production\nDATABASE_URL=sqlite://data.db\nSECRET_KEY=982347102983`}
									className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-emerald-400 font-mono text-xs leading-relaxed focus:outline-none focus:border-emerald-500 whitespace-pre"
								/>
							</div>
						</>
					)}

					{/* TYPE 6: PERSONAL INFO */}
					{type === "personal_info" && (
						<>
							{/* Standard Names */}
							<div className="grid grid-cols-2 gap-3">
								<div>
									<label className="block text-slate-400 font-mono mb-1">First Name</label>
									<input
										type="text"
										value={firstName}
										onChange={(e) => {
											setFirstName(e.target.value);
											if (!fullName || fullName === `${firstName} ${lastName}`.trim()) {
												setFullName(`${e.target.value} ${lastName}`.trim());
											}
										}}
										placeholder="First Name"
										className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-medium focus:outline-none focus:border-emerald-500"
									/>
								</div>
								<div>
									<label className="block text-slate-400 font-mono mb-1">Last Name</label>
									<input
										type="text"
										value={lastName}
										onChange={(e) => {
											setLastName(e.target.value);
											if (!fullName || fullName === `${firstName} ${lastName}`.trim()) {
												setFullName(`${firstName} ${e.target.value}`.trim());
											}
										}}
										placeholder="Last Name"
										className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-medium focus:outline-none focus:border-emerald-500"
									/>
								</div>
							</div>

							{/* Arabic First & Last Names */}
							<div className="grid grid-cols-2 gap-3">
								<div>
									<div className="flex items-center justify-between mb-1">
										<label className="text-slate-400 font-mono">First Name (Arabic)</label>
										<span className="text-slate-500 font-sans text-[11px]" dir="rtl">الاسم بالعربية</span>
									</div>
									<input
										type="text"
										dir="rtl"
										value={firstNameArabic}
										onChange={(e) => {
											setFirstNameArabic(e.target.value);
											if (!fullNameArabic || fullNameArabic === `${firstNameArabic} ${lastNameArabic}`.trim()) {
												setFullNameArabic(`${e.target.value} ${lastNameArabic}`.trim());
											}
										}}
										placeholder="الاسم الشخصي"
										className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-medium text-right focus:outline-none focus:border-emerald-500"
									/>
								</div>
								<div>
									<div className="flex items-center justify-between mb-1">
										<label className="text-slate-400 font-mono">Last Name (Arabic)</label>
										<span className="text-slate-500 font-sans text-[11px]" dir="rtl">اللقب بالعربية</span>
									</div>
									<input
										type="text"
										dir="rtl"
										value={lastNameArabic}
										onChange={(e) => {
											setLastNameArabic(e.target.value);
											if (!fullNameArabic || fullNameArabic === `${firstNameArabic} ${lastNameArabic}`.trim()) {
												setFullNameArabic(`${firstNameArabic} ${e.target.value}`.trim());
											}
										}}
										placeholder="اللقب"
										className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-medium text-right focus:outline-none focus:border-emerald-500"
									/>
								</div>
							</div>

							{/* Full Names (Latin & Arabic) */}
							<div className="grid grid-cols-2 gap-3">
								<div>
									<label className="block text-slate-400 font-mono mb-1">Full Name</label>
									<input
										type="text"
										value={fullName}
										onChange={(e) => setFullName(e.target.value)}
										placeholder="Full Name"
										className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-medium focus:outline-none focus:border-emerald-500"
									/>
								</div>
								<div>
									<div className="flex items-center justify-between mb-1">
										<label className="text-slate-400 font-mono">Full Name (Arabic)</label>
										<span className="text-slate-500 font-sans text-[11px]" dir="rtl">الاسم الكامل</span>
									</div>
									<input
										type="text"
										dir="rtl"
										value={fullNameArabic}
										onChange={(e) => setFullNameArabic(e.target.value)}
										placeholder="الاسم الكامل"
										className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-medium text-right focus:outline-none focus:border-emerald-500"
									/>
								</div>
							</div>

							{/* Dates, Gender & Auto Age */}
							<div className="grid grid-cols-3 gap-3">
								<div>
									<div className="flex items-center justify-between mb-1">
										<label className="block text-slate-400 font-mono">Birth Date</label>
										{birthDate && !birthDateError && (
											<span className="text-emerald-400 text-[10px] font-mono">Valid</span>
										)}
									</div>
									<input
										type="date"
										value={birthDate}
										onChange={(e) => {
											const val = e.target.value;
											setBirthDate(val);
											if (isFutureDate(val)) {
												setBirthDateError("Birth date cannot be in the future.");
											} else {
												setBirthDateError("");
											}
											const calculatedAge = calculateAgeFromDob(val);
											if (calculatedAge !== "") {
												setAge(calculatedAge);
											}
										}}
										className={`w-full px-3 py-2 bg-[#09090b] border rounded-lg text-white font-mono focus:outline-none ${
											birthDateError ? "border-red-500 focus:border-red-400" : "border-slate-800 focus:border-emerald-500"
										}`}
									/>
									{birthDateError && (
										<span className="text-red-400 text-[10px] font-mono block mt-1">{birthDateError}</span>
									)}
								</div>
								<div>
									<label className="block text-slate-400 font-mono mb-1">Gender</label>
									<select
										value={gender}
										onChange={(e) => setGender(e.target.value)}
										className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
									>
										<option value="">Unspecified</option>
										<option value="Male">Male</option>
										<option value="Female">Female</option>
										<option value="Other">Other</option>
									</select>
								</div>
								<div>
									<div className="flex items-center justify-between mb-1">
										<label className="block text-slate-400 font-mono">Age</label>
										{age && birthDate && (
											<span className="text-emerald-400 text-[10px] font-mono font-bold">Auto</span>
										)}
									</div>
									<input
										type="number"
										min="0"
										max="150"
										value={age}
										onChange={(e) => setAge(e.target.value)}
										placeholder="30"
										className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
									/>
								</div>
							</div>

							{/* 18-Digit NIN Field */}
							<div>
								<div className="flex items-center justify-between mb-1">
									<label className="text-slate-400 font-mono">National Identification Number (NIN - 18 Digits)</label>
									{nin ? (
										<span className={`text-[10px] font-mono font-bold ${nin.length === 18 ? "text-emerald-400" : "text-amber-400"}`}>
											{nin.length === 18 ? "✓ 18 digits valid" : `${nin.length}/18 digits`}
										</span>
									) : (
										<span className="text-slate-500 text-[10px] font-mono">Exactly 18 digits</span>
									)}
								</div>
								<input
									type="text"
									value={nin}
									onChange={(e) => {
										const cleaned = e.target.value.replace(/\D/g, "").slice(0, 18);
										setNin(cleaned);
										if (cleaned.length > 0 && cleaned.length !== 18) {
											setNinError("NIN must be exactly 18 digits.");
										} else {
											setNinError("");
										}
										if (!nationalId || /^\d{0,18}$/.test(nationalId)) {
											setNationalId(cleaned);
										}
									}}
									placeholder="18-digit NIN"
									maxLength={18}
									className={`w-full px-3 py-2 bg-[#09090b] border rounded-lg text-white font-mono tracking-wider focus:outline-none ${
										nin && nin.length !== 18 ? "border-amber-500/70 focus:border-amber-400" : nin && nin.length === 18 ? "border-emerald-500/70 focus:border-emerald-400" : "border-slate-800 focus:border-emerald-500"
									}`}
								/>
								{ninError && (
									<p className="text-[10px] text-amber-400 font-mono mt-1">{ninError}</p>
								)}
							</div>

							{/* Primary Phone & Email */}
							<div className="grid grid-cols-2 gap-3">
								<div>
									<label className="block text-slate-400 font-mono mb-1">Primary Phone Number</label>
									<input
										type="text"
										value={phone}
										onChange={(e) => setPhone(e.target.value)}
										placeholder="Phone Number"
										className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
									/>
								</div>
								<div>
									<label className="block text-slate-400 font-mono mb-1">Primary Email Address</label>
									<input
										type="email"
										value={email}
										onChange={(e) => setEmail(e.target.value)}
										placeholder="Email Address"
										className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
									/>
								</div>
							</div>

							{/* Extra Phone Numbers */}
							<div className="space-y-2 border-t border-slate-800/60 pt-2">
								<div className="flex justify-between items-center">
									<label className="text-[11px] font-mono text-slate-400 uppercase">Additional Phone Numbers</label>
									<button
										type="button"
										onClick={() => setExtraPhones([...extraPhones, { label: "Work", phone: "" }])}
										className="text-[11px] text-emerald-400 hover:underline flex items-center gap-1 font-mono"
									>
										<Plus className="w-3 h-3" />
										<span>Add Phone</span>
									</button>
								</div>
								{extraPhones.map((entry, idx) => (
									<div key={idx} className="flex items-center gap-2">
										<input
											type="text"
											value={entry.label || ""}
											onChange={(e) => {
												const next = [...extraPhones];
												next[idx].label = e.target.value;
												setExtraPhones(next);
											}}
											placeholder="Label"
											className="w-28 px-2.5 py-1.5 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono text-xs"
										/>
										<input
											type="text"
											value={entry.phone}
											onChange={(e) => {
												const next = [...extraPhones];
												next[idx].phone = e.target.value;
												setExtraPhones(next);
											}}
											placeholder="Phone Number"
											className="flex-1 px-2.5 py-1.5 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono text-xs"
										/>
										<button
											type="button"
											onClick={() => setExtraPhones(extraPhones.filter((_, i) => i !== idx))}
											className="p-1.5 text-slate-500 hover:text-red-400 rounded-lg"
										>
											<Trash2 className="w-3.5 h-3.5" />
										</button>
									</div>
								))}
							</div>

							{/* Extra Email Addresses */}
							<div className="space-y-2 border-t border-slate-800/60 pt-2">
								<div className="flex justify-between items-center">
									<label className="text-[11px] font-mono text-slate-400 uppercase">Additional Email Addresses</label>
									<button
										type="button"
										onClick={() => setExtraEmails([...extraEmails, { label: "Work", email: "" }])}
										className="text-[11px] text-emerald-400 hover:underline flex items-center gap-1 font-mono"
									>
										<Plus className="w-3 h-3" />
										<span>Add Email</span>
									</button>
								</div>
								{extraEmails.map((entry, idx) => (
									<div key={idx} className="flex items-center gap-2">
										<input
											type="text"
											value={entry.label || ""}
											onChange={(e) => {
												const next = [...extraEmails];
												next[idx].label = e.target.value;
												setExtraEmails(next);
											}}
											placeholder="Label"
											className="w-28 px-2.5 py-1.5 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono text-xs"
										/>
										<input
											type="email"
											value={entry.email}
											onChange={(e) => {
												const next = [...extraEmails];
												next[idx].email = e.target.value;
												setExtraEmails(next);
											}}
											placeholder="Email Address"
											className="flex-1 px-2.5 py-1.5 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono text-xs"
										/>
										<button
											type="button"
											onClick={() => setExtraEmails(extraEmails.filter((_, i) => i !== idx))}
											className="p-1.5 text-slate-500 hover:text-red-400 rounded-lg"
										>
											<Trash2 className="w-3.5 h-3.5" />
										</button>
									</div>
								))}
							</div>

							{/* CASCADING GEOGRAPHIC LOCATION (Country -> State/Wilaya -> City/Commune) */}
							<div className="space-y-3 border-t border-slate-800/60 pt-3">
								<span className="text-[11px] font-mono text-slate-400 uppercase block tracking-wider">
									Geographic Location & Address
								</span>

								{/* Country Selector */}
								<div>
									<div className="flex items-center justify-between mb-1">
										<label className="text-slate-400 font-mono">Country</label>
										<button
											type="button"
											onClick={() => setCustomCountry(!customCountry)}
											className="text-[10px] text-emerald-400 hover:underline font-mono"
										>
											{customCountry ? "Choose from list" : "Type custom"}
										</button>
									</div>
									{customCountry ? (
										<input
											type="text"
											value={country}
											onChange={(e) => setCountry(e.target.value)}
											placeholder="e.g. Algeria, France, United States..."
											className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-medium focus:outline-none focus:border-emerald-500"
										/>
									) : (
										<select
											value={country}
											onChange={(e) => {
												const nextCountry = e.target.value;
												setCountry(nextCountry);
												const states = getStatesForCountry(nextCountry);
												if (!states.some((s) => s.toLowerCase() === stateProvince.toLowerCase())) {
													setStateProvince("");
													setCity("");
												}
											}}
											className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
										>
											<option value="">Select Country</option>
											{POPULAR_COUNTRIES.map((c) => (
												<option key={c} value={c}>{c}</option>
											))}
											{country && !POPULAR_COUNTRIES.includes(country) && (
												<option value={country}>{country}</option>
											)}
										</select>
									)}
								</div>

								{/* State / Wilaya & City / Commune Cascading Dropdowns */}
								<div className="grid grid-cols-2 gap-3">
									{/* State / Wilaya */}
									<div>
										<div className="flex items-center justify-between mb-1">
											<label className="text-slate-400 font-mono">
												{country.toLowerCase() === "algeria" ? "State / Wilaya (58)" : "State / Province"}
											</label>
											<button
												type="button"
												onClick={() => setCustomState(!customState)}
												className="text-[10px] text-emerald-400 hover:underline font-mono"
											>
												{customState ? "Choose from list" : "Type custom"}
											</button>
										</div>
										{customState || getStatesForCountry(country).length === 0 ? (
											<input
												type="text"
												value={stateProvince}
												onChange={(e) => setStateProvince(e.target.value)}
												placeholder={country.toLowerCase() === "algeria" ? "16 - Alger" : "State/Province"}
												className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-medium focus:outline-none focus:border-emerald-500"
											/>
										) : (
											<select
												value={stateProvince}
												onChange={(e) => {
													const nextState = e.target.value;
													setStateProvince(nextState);
													const cities = getCitiesForState(country, nextState);
													if (!cities.some((ci) => ci.toLowerCase() === city.toLowerCase())) {
														setCity("");
													}
												}}
												className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
											>
												<option value="">Select {country.toLowerCase() === "algeria" ? "Wilaya" : "State"}</option>
												{getStatesForCountry(country).map((s) => (
													<option key={s} value={s}>{s}</option>
												))}
												{stateProvince && !getStatesForCountry(country).includes(stateProvince) && (
													<option value={stateProvince}>{stateProvince}</option>
												)}
											</select>
										)}
									</div>

									{/* City / Commune */}
									<div>
										<div className="flex items-center justify-between mb-1">
											<label className="text-slate-400 font-mono">
												{country.toLowerCase() === "algeria" ? "City / Commune" : "City"}
											</label>
											<button
												type="button"
												onClick={() => setCustomCity(!customCity)}
												className="text-[10px] text-emerald-400 hover:underline font-mono"
											>
												{customCity ? "Choose from list" : "Type custom"}
											</button>
										</div>
										{customCity || getCitiesForState(country, stateProvince).length === 0 ? (
											<input
												type="text"
												value={city}
												onChange={(e) => setCity(e.target.value)}
												placeholder="City or Commune"
												className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-medium focus:outline-none focus:border-emerald-500"
											/>
										) : (
											<select
												value={city}
												onChange={(e) => setCity(e.target.value)}
												className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
											>
												<option value="">Select {country.toLowerCase() === "algeria" ? "Commune / City" : "City"}</option>
												{getCitiesForState(country, stateProvince).map((ci) => (
													<option key={ci} value={ci}>{ci}</option>
												))}
												{city && !getCitiesForState(country, stateProvince).includes(city) && (
													<option value={city}>{city}</option>
												)}
											</select>
										)}
									</div>
								</div>

								{/* Postal Code & Address Lines */}
								<div className="grid grid-cols-3 gap-3">
									<div className="col-span-2">
										<label className="block text-slate-400 font-mono mb-1">Address Line 1</label>
										<input
											type="text"
											value={addressLine1}
											onChange={(e) => setAddressLine1(e.target.value)}
											placeholder="Street Address, Building, Apt..."
											className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-medium focus:outline-none focus:border-emerald-500"
										/>
									</div>
									<div>
										<label className="block text-slate-400 font-mono mb-1">Postal Code</label>
										<input
											type="text"
											value={postalCode}
											onChange={(e) => setPostalCode(e.target.value)}
											placeholder="e.g. 16000"
											className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-mono focus:outline-none focus:border-emerald-500"
										/>
									</div>
								</div>

								<div>
									<label className="block text-slate-400 font-mono mb-1">Address Line 2 (Optional)</label>
									<input
										type="text"
										value={addressLine2}
										onChange={(e) => setAddressLine2(e.target.value)}
										placeholder="Suite, Floor, Department, Unit..."
										className="w-full px-3 py-2 bg-[#09090b] border border-slate-800 rounded-lg text-white font-medium focus:outline-none focus:border-emerald-500"
									/>
								</div>
							</div>
						</>
					)}

					{/* Custom Fields */}
					<div className="space-y-2 border-t border-zinc-800/80 pt-3">
						<div className="flex justify-between items-center">
							<label className="text-[11px] font-mono text-zinc-400 uppercase">Custom Fields</label>
							<button
								type="button"
								onClick={() => {
									setCustomFields((prev) => [
										...prev,
										{ id: `cf-${Date.now()}-${prev.length}`, label: "", value: "", hidden: false },
									]);
									setIsDirty(true);
								}}
								className="text-[11px] text-emerald-400 hover:underline flex items-center gap-1 font-mono"
							>
								<Plus className="w-3 h-3" />
								<span>Add Field</span>
							</button>
						</div>
						{customFields.map((field, idx) => (
							<div key={field.id} className="flex items-center gap-2">
								<input
									type="text"
									value={field.label}
									onChange={(e) => {
										const next = [...customFields];
										next[idx] = { ...next[idx], label: e.target.value };
										setCustomFields(next);
									}}
									placeholder="Label"
									className="w-28 px-2.5 py-1.5 bg-[var(--background)] border border-zinc-800 rounded-lg text-white font-mono text-xs"
								/>
								<input
									type={field.hidden ? "password" : "text"}
									value={field.value}
									onChange={(e) => {
										const next = [...customFields];
										next[idx] = { ...next[idx], value: e.target.value };
										setCustomFields(next);
									}}
									placeholder="Value"
									className="flex-1 px-2.5 py-1.5 bg-[var(--background)] border border-zinc-800 rounded-lg text-white font-mono text-xs"
								/>
								<button
									type="button"
									onClick={() => {
										const next = [...customFields];
										next[idx] = { ...next[idx], hidden: !next[idx].hidden };
										setCustomFields(next);
									}}
									aria-label={field.hidden ? "Make field visible" : "Mask field value"}
									title={field.hidden ? "Hidden field" : "Visible field"}
									className={`p-1.5 rounded-lg ${field.hidden ? "text-emerald-400" : "text-zinc-500 hover:text-zinc-200"}`}
								>
									{field.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
								</button>
								<button
									type="button"
									onClick={() => setCustomFields(customFields.filter((_, i) => i !== idx))}
									aria-label="Remove custom field"
									className="p-1.5 text-zinc-500 hover:text-red-400 rounded-lg"
								>
									<Trash2 className="w-3.5 h-3.5" />
								</button>
							</div>
						))}
					</div>

					{/* Recovery Codes */}
					<div>
						<label className="block text-zinc-400 font-mono mb-1">Recovery / Backup Codes (One per line, optional)</label>
						<textarea
							rows={3}
							value={recoveryCodesStr}
							onChange={(e) => setRecoveryCodesStr(e.target.value)}
							placeholder={"ABCD-1234\nEFGH-5678"}
							className="w-full px-3 py-2 bg-[var(--background)] border border-zinc-800 rounded-lg text-white font-mono text-xs focus:outline-none focus:border-emerald-500"
						/>
					</div>

					<div>
						<label className="block text-zinc-400 font-mono mb-1">Tags (Comma-separated)</label>
						<input
							type="text"
							value={tagsStr}
							onChange={(e) => setTagsStr(e.target.value)}
							placeholder="Development, Cloud, Identity"
							className="w-full px-3 py-2 bg-[var(--background)] border border-zinc-800 rounded-lg text-white font-mono"
						/>
					</div>

					<div>
						<label className="block text-zinc-400 font-mono mb-1">Additional Notes</label>
						<input
							type="text"
							value={notes}
							onChange={(e) => setNotes(e.target.value)}
							placeholder="Optional context..."
							className="w-full px-3 py-2 bg-[var(--background)] border border-zinc-800 rounded-lg text-white font-sans"
						/>
					</div>

					<div className="pt-4 border-t border-zinc-800 flex justify-end gap-2">
						<button
							type="button"
							onClick={requestClose}
							className="px-4 py-2 bg-[var(--elevated)] hover:bg-zinc-800 text-zinc-300 font-semibold rounded-lg"
						>
							Cancel
						</button>
						<button
							type="submit"
							className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-[#003824] font-bold rounded-lg flex items-center gap-1.5"
						>
							<Save className="w-4 h-4" />
							<span>Save</span>
						</button>
					</div>
				</form>
			</div>
		</div>
	);
};
