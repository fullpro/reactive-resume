import { rawSkills } from "./skills";
import { stopwords } from "./stopwords";

/** A weighted term extracted from a job description. */
export type JdTerm = {
	/** Normalized term (unigram or space-joined bigram). */
	term: string;
	/** Final weight used for bullet scoring. */
	weight: number;
	/** Raw occurrence count in the job description. */
	tf: number;
	isBigram: boolean;
	/** Whether the term appears in the first lines of the JD (usually the job title). */
	inTitle: boolean;
	/** Whether the term is in the curated skills dictionary. */
	isSkill: boolean;
};

const BIGRAM_BOOST = 1.5;
const TITLE_BOOST = 2;
const SKILL_BOOST = 1.5;
const GENERIC_DAMPING = 0.25;

/**
 * Role/seniority words that appear in almost every job title and resume
 * bullet. As unigrams they are noise (every bullet "matches" a Senior
 * Engineer JD), so their weight is dampened — informative bigrams like
 * "data engineer" keep their full weight.
 */
const genericRoleWords: ReadonlySet<string> = new Set([
	"senior",
	"junior",
	"staff",
	"principal",
	"lead",
	"engineer",
	"developer",
	"architect",
	"manager",
	"director",
	"analyst",
	"specialist",
	"consultant",
	"intern",
	"software",
	"technology",
	"technical",
	"solution",
	"service",
	"product",
	"platform",
	"system",
	"application",
	"tool",
	"build",
	"design",
	"develop",
	"create",
	"manage",
	"maintain",
	"implement",
	"use",
	"using",
]);

/** Tokens that survive normalization but carry no signal. */
const isNoise = (token: string) => token.length < 2 || /^\d+(\.\d+)?$/.test(token);

/**
 * Light suffix normalization so plural/inflected forms in the JD match the
 * forms used in resume bullets ("pipelines" ↔ "pipeline", "designed" ↔
 * "design"). Applied identically to both sides, so imperfect stems still
 * match each other.
 */
const stem = (token: string): string => {
	// Tech tokens like node.js, .net, c++, c# are never inflected — leave them alone.
	if (/[.+#]/.test(token)) return token;
	if (token.endsWith("ies") && token.length >= 6) return `${token.slice(0, -3)}y`;
	if (token.endsWith("ing") && token.length >= 7) return token.slice(0, -3);
	if (token.endsWith("ed") && token.length >= 6) return token.slice(0, -2);
	if (token.endsWith("s") && !/(ss|us|is)$/.test(token) && token.length >= 4) return token.slice(0, -1);
	return token;
};

/**
 * Splits text into normalized tokens. Keeps `+`, `#`, and `.` when they are
 * part of a token (`c++`, `c#`, `node.js`, `.net`) and lowercases everything.
 * Stopwords are mapped to `null` placeholders so that bigrams never span a
 * stopword, while token adjacency is still preserved.
 */
export const tokenize = (text: string): (string | null)[] =>
	text
		.toLowerCase()
		.split(/[^a-z0-9+#.]+/)
		.map((raw) => raw.replace(/^[.]+(?![a-z])/, "").replace(/[.]+$/, ""))
		.filter((token) => token.length > 0)
		.map((token) => {
			if (stopwords.has(token)) return null;
			const stemmed = stem(token);
			if (stopwords.has(stemmed) || isNoise(stemmed)) return null;
			return stemmed;
		});

/** Unigrams and bigrams present in a text, for overlap matching. */
export const termsOf = (text: string): Set<string> => {
	const tokens = tokenize(text);
	const terms = new Set<string>();
	for (const [i, token] of tokens.entries()) {
		if (!token) continue;
		terms.add(token);
		const next = tokens[i + 1];
		if (next) terms.add(`${token} ${next}`);
	}
	return terms;
};

/** Skills dictionary normalized through the same tokenizer as everything else. */
const normalizedSkills: ReadonlySet<string> = new Set(
	rawSkills
		.map((skill) =>
			tokenize(skill)
				.filter((token): token is string => token !== null)
				.join(" "),
		)
		.filter((skill) => skill.length > 0),
);

/**
 * Extracts weighted unigram and bigram terms from a job description.
 * Weight: `(1 + ln(tf)) × 1.5 if bigram × 2 if in title lines × 1.5 if known skill`.
 */
export const extractJdTerms = (jobDescription: string): JdTerm[] => {
	const lines = jobDescription.split(/\r?\n/).filter((line) => line.trim().length > 0);
	const titleTerms = new Set<string>();
	for (const line of lines.slice(0, 2)) {
		for (const term of termsOf(line)) titleTerms.add(term);
	}

	const counts = new Map<string, number>();
	// Tokenize per line so bigrams never span line breaks.
	for (const line of lines) {
		const tokens = tokenize(line);
		for (const [i, token] of tokens.entries()) {
			if (!token) continue;
			counts.set(token, (counts.get(token) ?? 0) + 1);
			const next = tokens[i + 1];
			if (next) {
				const bigram = `${token} ${next}`;
				counts.set(bigram, (counts.get(bigram) ?? 0) + 1);
			}
		}
	}

	const terms: JdTerm[] = [];
	for (const [term, tf] of counts) {
		const isBigram = term.includes(" ");
		const inTitle = titleTerms.has(term);
		const isSkill = normalizedSkills.has(term);
		// The title boost is reserved for informative terms (bigrams/skills) —
		// generic title unigrams like "engineer" would otherwise drown out real
		// skill matches. Standalone role words are dampened for the same reason.
		const titleBoost = inTitle && (isBigram || isSkill) ? TITLE_BOOST : 1;
		const damping = !isBigram && !isSkill && genericRoleWords.has(term) ? GENERIC_DAMPING : 1;
		const weight =
			(1 + Math.log(tf)) * (isBigram ? BIGRAM_BOOST : 1) * titleBoost * (isSkill ? SKILL_BOOST : 1) * damping;
		terms.push({ term, weight, tf, isBigram, inTitle, isSkill });
	}

	return terms.sort((a, b) => b.weight - a.weight);
};

/**
 * Best-effort guess of the job title (first non-empty line) and company
 * ("at Acme" patterns near the top), used to prefill the tailored resume name.
 */
export const guessJobTitleAndCompany = (
	jobDescription: string,
): { title: string; company: string; suggestedName: string } => {
	const lines = jobDescription
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line.length > 0);

	let title = lines[0] ?? "";
	if (title.length > 80) title = `${title.slice(0, 77).replace(/\s+\S*$/, "")}…`;

	let company = "";
	for (const line of lines.slice(0, 10)) {
		const match = /\bat\s+([A-Z][\w&.'-]*(?:\s+[A-Z][\w&.'-]*){0,3})/.exec(line);
		if (match?.[1]) {
			company = match[1].replace(/[,.]$/, "");
			break;
		}
	}

	const suggestedName = company && title ? `${company} — ${title}` : title || company || "Tailored Resume";
	return { title, company, suggestedName };
};
