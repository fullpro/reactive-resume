import type { JdTerm } from "./keywords";
import { termsOf, tokenize } from "./keywords";

export type BulletScore = {
	score: number;
	/** JD terms found in the bullet, highest weight first — shown as chips in the UI. */
	matchedTerms: string[];
};

/**
 * Scores a bullet against the extracted JD terms: the sum of matched term
 * weights, dampened by bullet length so that long bullets do not win on
 * volume alone.
 */
export const scoreBullet = (bulletText: string, jdTerms: readonly JdTerm[]): BulletScore => {
	const bulletTerms = termsOf(bulletText);
	if (bulletTerms.size === 0) return { score: 0, matchedTerms: [] };

	const matched = jdTerms.filter((term) => bulletTerms.has(term.term));
	const total = matched.reduce((sum, term) => sum + term.weight, 0);

	const tokenCount = tokenize(bulletText).filter((token) => token !== null).length;
	const score = total / Math.log(5 + tokenCount);

	return { score, matchedTerms: matched.map((term) => term.term) };
};
