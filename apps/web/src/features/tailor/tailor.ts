import type { ResumeData } from "@reactive-resume/schema/resume/data";
import type { JdTerm } from "./keywords";
import { parseBullets, rebuildDescription } from "./bullets";
import { extractJdTerms } from "./keywords";
import { scoreBullet } from "./score";

export type TailorOptions = {
	/** Bullets to keep per experience/project (per role for multi-role experiences). */
	topN: number;
	/** Always keep at least this many bullets per item, even with zero matches. */
	minKeep: number;
	includeProjects: boolean;
	includeRoles: boolean;
};

export const defaultTailorOptions: TailorOptions = {
	topN: 4,
	minKeep: 2,
	includeProjects: true,
	includeRoles: true,
};

export type BulletReport = {
	index: number;
	text: string;
	score: number;
	matchedTerms: string[];
	/** Initially the algorithmic pick; the UI lets the user toggle it. */
	selected: boolean;
};

export type ItemReport = {
	sectionKey: "experience" | "projects";
	itemId: string;
	/** Set when the bullets belong to a role inside a multi-role experience. */
	roleId?: string;
	/** Human-readable label for the preview, e.g. "Acme — Senior Engineer". */
	label: string;
	bullets: BulletReport[];
};

export type TailorResult = {
	terms: JdTerm[];
	items: ItemReport[];
};

const selectBullets = (bullets: BulletReport[], options: TailorOptions): void => {
	const ranked = [...bullets].sort((a, b) => b.score - a.score || a.index - b.index);
	const picked = new Set(
		ranked
			.filter((bullet) => bullet.score > 0)
			.slice(0, options.topN)
			.map((bullet) => bullet.index),
	);

	// Pad with the earliest unpicked bullets to honor minKeep.
	for (const bullet of bullets) {
		if (picked.size >= Math.min(options.minKeep, bullets.length)) break;
		picked.add(bullet.index);
	}

	for (const bullet of bullets) bullet.selected = picked.has(bullet.index);
};

const reportFor = (
	descriptionHtml: string,
	terms: readonly JdTerm[],
	options: TailorOptions,
	meta: Omit<ItemReport, "bullets">,
): ItemReport | null => {
	const bullets = parseBullets(descriptionHtml).map((bullet) => ({
		...bullet,
		...scoreBullet(bullet.text, terms),
		selected: false,
	}));
	if (bullets.length === 0) return null;

	selectBullets(bullets, options);
	return { ...meta, bullets };
};

/**
 * Analyzes a resume against a job description. Returns the extracted JD terms
 * and a per-item report of scored bullets with the algorithmic selection
 * pre-applied. The input resume is never mutated; use {@link applyTailoring}
 * to materialize the tailored copy after the user adjusts selections.
 */
export const tailorResume = (
	data: ResumeData,
	jobDescription: string,
	options: TailorOptions = defaultTailorOptions,
): TailorResult => {
	const terms = extractJdTerms(jobDescription);
	const items: ItemReport[] = [];

	for (const item of data.sections.experience.items) {
		const baseLabel = [item.company, item.position].filter(Boolean).join(" — ");

		if (options.includeRoles && item.roles.length > 0) {
			for (const role of item.roles) {
				const report = reportFor(role.description, terms, options, {
					sectionKey: "experience",
					itemId: item.id,
					roleId: role.id,
					label: [item.company, role.position].filter(Boolean).join(" — "),
				});
				if (report) items.push(report);
			}
		}

		const report = reportFor(item.description, terms, options, {
			sectionKey: "experience",
			itemId: item.id,
			label: baseLabel,
		});
		if (report) items.push(report);
	}

	if (options.includeProjects) {
		for (const item of data.sections.projects.items) {
			const report = reportFor(item.description, terms, options, {
				sectionKey: "projects",
				itemId: item.id,
				label: item.name,
			});
			if (report) items.push(report);
		}
	}

	return { terms, items };
};

/**
 * Produces a tailored copy of the resume containing only the bullets marked
 * `selected` in the report. The original data is deep-cloned, never mutated.
 */
export const applyTailoring = (data: ResumeData, items: readonly ItemReport[]): ResumeData => {
	const tailored = structuredClone(data);

	for (const report of items) {
		const keep = new Set(report.bullets.filter((bullet) => bullet.selected).map((bullet) => bullet.index));

		if (report.sectionKey === "experience") {
			const item = tailored.sections.experience.items.find((candidate) => candidate.id === report.itemId);
			if (!item) continue;
			if (report.roleId) {
				const role = item.roles.find((candidate) => candidate.id === report.roleId);
				if (role) role.description = rebuildDescription(role.description, keep);
			} else {
				item.description = rebuildDescription(item.description, keep);
			}
		} else {
			const item = tailored.sections.projects.items.find((candidate) => candidate.id === report.itemId);
			if (item) item.description = rebuildDescription(item.description, keep);
		}
	}

	return tailored;
};
