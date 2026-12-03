import { argon2id } from "hash-wasm";
import type { EncryptedVaultPayload } from "../types";

const SALT_SIZE = 16;
const IV_SIZE = 12;

function bufToHex(buffer: Uint8Array): string {
	return Array.from(buffer)
		.map((b) => b.toString(16).padStart(2, "0"))
		.join("");
}

function hexToBuf(hex: string): Uint8Array {
	if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
		throw new Error("Invalid hex encoding.");
	}
	const bytes = new Uint8Array(hex.length / 2);
	for (let i = 0; i < hex.length; i += 2) {
		bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
	}
	return bytes;
}

export interface KdfParams {
	memorySize?: number;
	iterations?: number;
	parallelism?: number;
}

export function generateSaltHex(): string {
	const salt = new Uint8Array(SALT_SIZE);
	crypto.getRandomValues(salt);
	return bufToHex(salt);
}

export async function deriveMasterKey(
	password: string,
	saltHex: string,
	params?: KdfParams,
): Promise<CryptoKey> {
	const salt = hexToBuf(saltHex);
	const memorySize = Math.min(Math.max(Math.floor(params?.memorySize ?? 65536), 16384), 524288);
	const iterations = Math.min(Math.max(Math.floor(params?.iterations ?? 3), 2), 20);
	const parallelism = Math.min(Math.max(Math.floor(params?.parallelism ?? 1), 1), 8);

	let rawKey: Uint8Array | null = null;
	try {
		const hashHex = await argon2id({
			password,
			salt,
			parallelism,
			memorySize,
			iterations,
			hashLength: 32,
			outputType: "hex",
		});
		rawKey = hexToBuf(hashHex);

		return await crypto.subtle.importKey(
			"raw",
			rawKey as BufferSource,
			{ name: "AES-GCM", length: 256 },
			false,
			["encrypt", "decrypt"],
		);
	} catch (e) {
		console.error("Argon2id key derivation error:", e);
		throw new Error("Failed to derive master cryptographic key using Argon2id.");
	} finally {
		if (rawKey) {
			rawKey.fill(0);
		}
	}
}

export async function encryptVaultData(
	data: unknown,
	key: CryptoKey,
): Promise<EncryptedVaultPayload> {
	const enc = new TextEncoder();
	const plaintext = enc.encode(JSON.stringify(data));
	const iv = new Uint8Array(IV_SIZE);
	crypto.getRandomValues(iv);

	const ciphertextWithTag = await crypto.subtle.encrypt(
		{ name: "AES-GCM", iv: iv as BufferSource },
		key,
		plaintext,
	);

	const cipherArray = new Uint8Array(ciphertextWithTag);
	// AES-GCM tag is the last 16 bytes in WebCrypto output
	const ciphertext = cipherArray.slice(0, cipherArray.length - 16);
	const tag = cipherArray.slice(cipherArray.length - 16);

	return {
		ivHex: bufToHex(iv),
		ciphertextHex: bufToHex(ciphertext),
		tagHex: bufToHex(tag),
	};
}

export async function decryptVaultData<T = unknown>(
	payload: EncryptedVaultPayload,
	key: CryptoKey,
): Promise<T> {
	const iv = hexToBuf(payload.ivHex);
	const ciphertext = hexToBuf(payload.ciphertextHex);
	const tag = hexToBuf(payload.tagHex);

	// Reconstruct WebCrypto payload (ciphertext + tag)
	const combined = new Uint8Array(ciphertext.length + tag.length);
	combined.set(ciphertext, 0);
	combined.set(tag, ciphertext.length);

	const decryptedBuffer = await crypto.subtle.decrypt(
		{ name: "AES-GCM", iv: iv as BufferSource },
		key,
		combined as BufferSource,
	);

	const dec = new TextDecoder();
	const plaintext = dec.decode(decryptedBuffer);
	return JSON.parse(plaintext) as T;
}

function getRandomChar(charset: string): string {
	const len = charset.length;
	const maxValid = 256 - (256 % len);
	const buf = new Uint8Array(1);
	while (true) {
		crypto.getRandomValues(buf);
		if (buf[0] < maxValid) {
			return charset[buf[0] % len];
		}
	}
}

function getRandomInt(maxExclusive: number): number {
	const buf = new Uint32Array(1);
	const maxValid = 0x100000000 - (0x100000000 % maxExclusive);
	while (true) {
		crypto.getRandomValues(buf);
		if (buf[0] < maxValid) {
			return buf[0] % maxExclusive;
		}
	}
}

export function generatePassword(options?: {
	length?: number;
	uppercase?: boolean;
	lowercase?: boolean;
	numbers?: boolean;
	symbols?: boolean;
	excludeAmbiguous?: boolean;
}): string {
	const rawLength = Number.isFinite(options?.length) ? Math.floor(options!.length!) : 20;
	const length = Math.min(Math.max(rawLength, 8), 128);
	const uppercase = options?.uppercase ?? true;
	const lowercase = options?.lowercase ?? true;
	const numbers = options?.numbers ?? true;
	const symbols = options?.symbols ?? true;
	const excludeAmbiguous = options?.excludeAmbiguous ?? false;

	const filterAmbiguous = (chars: string) =>
		excludeAmbiguous ? chars.replace(/[0O1lI|`'"]/g, "") : chars;

	const LOWERCASE = filterAmbiguous("abcdefghijklmnopqrstuvwxyz");
	const UPPERCASE = filterAmbiguous("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
	const NUMBERS = filterAmbiguous("0123456789");
	const SYMBOLS = filterAmbiguous("!@#$%^&*()_+-=[]{}|;:,.<>?");

	let charset = "";
	const requiredChars: string[] = [];

	if (lowercase) {
		charset += LOWERCASE;
		requiredChars.push(getRandomChar(LOWERCASE));
	}
	if (uppercase) {
		charset += UPPERCASE;
		requiredChars.push(getRandomChar(UPPERCASE));
	}
	if (numbers) {
		charset += NUMBERS;
		requiredChars.push(getRandomChar(NUMBERS));
	}
	if (symbols) {
		charset += SYMBOLS;
		requiredChars.push(getRandomChar(SYMBOLS));
	}

	if (!charset) {
		charset = LOWERCASE + UPPERCASE + NUMBERS;
		requiredChars.push(getRandomChar(LOWERCASE));
	}

	const resultChars: string[] = [...requiredChars];
	const remaining = length - resultChars.length;
	for (let i = 0; i < remaining; i++) {
		resultChars.push(getRandomChar(charset));
	}

	for (let i = resultChars.length - 1; i > 0; i--) {
		const j = getRandomInt(i + 1);
		const temp = resultChars[i];
		resultChars[i] = resultChars[j];
		resultChars[j] = temp;
	}

	return resultChars.join("");
}

const PASSPHRASE_WORDS = [
	"amber", "anchor", "anvil", "apple", "arctic", "arrow", "atlas", "autumn",
	"badger", "bamboo", "banjo", "barge", "basalt", "beacon", "berry", "birch",
	"bison", "blade", "blizzard", "bloom", "boulder", "branch", "breeze", "bridge",
	"bronze", "brook", "cabin", "cactus", "canyon", "cargo", "cedar", "chalk",
	"cider", "cipher", "citadel", "cliff", "cloud", "clover", "cobalt", "comet",
	"compass", "copper", "coral", "crane", "crater", "creek", "crest", "crimson",
	"crystal", "cypress", "dagger", "dawn", "delta", "desert", "dolphin", "drift",
	"dune", "eagle", "echo", "elm", "ember", "emerald", "falcon", "fern",
	"fjord", "flint", "forest", "forge", "fossil", "fox", "frost", "galaxy",
	"garnet", "geyser", "glacier", "granite", "grove", "harbor", "harvest", "hawk",
	"hazel", "hearth", "helium", "heron", "horizon", "indigo", "iris", "iron",
	"island", "ivory", "jade", "jaguar", "jasper", "juniper", "kayak", "kelp",
	"kestrel", "kindle", "lagoon", "lantern", "larch", "laurel", "lava", "lemon",
	"lichen", "linden", "lotus", "lunar", "lynx", "magnet", "mango", "maple",
	"marble", "marsh", "meadow", "mercury", "mesa", "meteor", "mint", "mist",
	"monarch", "moss", "nebula", "nectar", "nickel", "north", "nutmeg", "oak",
	"oasis", "obsidian", "ocean", "olive", "onyx", "opal", "orbit", "orchid",
	"osprey", "otter", "oxide", "palm", "panther", "pebble", "pelican", "pepper",
	"pine", "planet", "plaza", "plume", "polar", "poplar", "prairie", "prism",
	"pulse", "quartz", "quiver", "radish", "rain", "raven", "reef", "ridge",
	"river", "robin", "rocket", "saffron", "sage", "salmon", "sand", "sapphire",
	"saturn", "scarlet", "sequoia", "shadow", "shale", "shell", "sierra", "silver",
	"slate", "smoke", "solar", "sparrow", "spruce", "star", "steel", "stone",
	"storm", "summit", "sunset", "swift", "talon", "tangerine", "thistle", "thunder",
	"timber", "topaz", "torch", "trail", "trident", "tundra", "turbine", "umber",
	"valley", "vapor", "velvet", "verdict", "vertex", "violet", "volcano", "walnut",
	"wave", "willow", "wind", "winter", "wolf", "zenith", "zephyr", "zinc",
];

export function generatePassphrase(options?: {
	wordCount?: number;
	separator?: string;
	capitalize?: boolean;
	includeNumber?: boolean;
}): string {
	const count = Math.min(Math.max(Math.floor(options?.wordCount ?? 5), 3), 10);
	const separator = options?.separator ?? "-";
	const capitalize = options?.capitalize ?? true;
	const includeNumber = options?.includeNumber ?? true;

	const words: string[] = [];
	for (let i = 0; i < count; i++) {
		let word = PASSPHRASE_WORDS[getRandomInt(PASSPHRASE_WORDS.length)];
		if (capitalize) {
			word = word[0].toUpperCase() + word.slice(1);
		}
		words.push(word);
	}

	if (includeNumber) {
		const idx = getRandomInt(words.length);
		words[idx] = `${words[idx]}${getRandomInt(90) + 10}`;
	}

	return words.join(separator);
}

export function calculatePasswordEntropy(password: string): number {
	if (!password) return 0;
	let poolSize = 0;
	if (/[a-z]/.test(password)) poolSize += 26;
	if (/[A-Z]/.test(password)) poolSize += 26;
	if (/[0-9]/.test(password)) poolSize += 10;
	if (/[^a-zA-Z0-9]/.test(password)) poolSize += 32;

	if (poolSize === 0) return 0;
	return Math.round(password.length * Math.log2(poolSize));
}

export interface PasswordStrengthResult {
	bits: number;
	level: 1 | 2 | 3 | 4;
	label: "Weak" | "Fair" | "Strong" | "Very Strong";
	color: string;
	bg: string;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
	const bits = calculatePasswordEntropy(password);
	if (bits >= 80) {
		return { bits, level: 4, label: "Very Strong", color: "text-emerald-300", bg: "bg-emerald-500" };
	}
	if (bits >= 60) {
		return { bits, level: 3, label: "Strong", color: "text-emerald-400", bg: "bg-emerald-400" };
	}
	if (bits >= 40) {
		return { bits, level: 2, label: "Fair", color: "text-amber-400", bg: "bg-amber-500" };
	}
	return { bits, level: 1, label: "Weak", color: "text-red-400", bg: "bg-red-500" };
}

const COMMON_PASSWORDS = new Set([
	"123456", "password", "12345678", "qwerty", "123456789", "12345", "1234",
	"111111", "1234567", "dragon", "123123", "baseball", "abc123", "football",
	"monkey", "letmein", "shadow", "master", "666666", "qwertyuiop", "123321",
	"mustang", "1234567890", "michael", "654321", "superman", "1qaz2wsx",
	"7777777", "121212", "000000", "qazwsx", "123qwe", "killer", "trustno1",
	"jordan", "jennifer", "zxcvbnm", "asdfgh", "hunter", "buster", "soccer",
	"harley", "batman", "andrew", "tigger", "sunshine", "iloveyou", "2000",
	"charlie", "robert", "thomas", "hockey", "ranger", "daniel", "starwars",
	"klaster", "112233", "george", "computer", "michelle", "jessica", "pepper",
	"1111", "zxcvbn", "555555", "11111111", "131313", "freedom", "777777",
	"pass", "maggie", "159753", "aaaaaa", "ginger", "princess", "joshua",
	"cheese", "amanda", "summer", "love", "ashley", "nicole", "chelsea",
	"biteme", "matthew", "access", "yankees", "987654321", "dallas", "austin",
	"thunder", "taylor", "matrix", "admin", "admin123", "root", "toor",
	"welcome", "welcome1", "p@ssw0rd", "passw0rd", "password1", "password123",
	"qwerty123", "changeme", "default", "guest", "test1234", "secret",
]);

const KEYBOARD_WALKS = ["qwerty", "asdfgh", "zxcvbn", "123456", "098765", "qazwsx", "1qaz2wsx"];

export function detectPasswordPatternIssues(password: string): string[] {
	if (!password) return [];
	const issues: string[] = [];
	const lower = password.toLowerCase();

	if (COMMON_PASSWORDS.has(lower)) {
		issues.push("Common breached password");
	}
	if (KEYBOARD_WALKS.some((walk) => lower.includes(walk))) {
		issues.push("Keyboard sequence");
	}
	if (/(.)\1{3,}/.test(password)) {
		issues.push("Repeated characters");
	}
	if (/(?:19[5-9]\d|20[0-3]\d)/.test(password) && password.length < 14) {
		issues.push("Contains year pattern");
	}
	return issues;
}
