/**
 * Bullet segmentation for the HTML `description` strings produced by the
 * resume editor (tiptap). Bullets are `<li>` elements; descriptions without a
 * list fall back to top-level `<p>` paragraphs, then to the whole text.
 *
 * Runs in the browser (and happy-dom in tests) — relies on the native
 * `DOMParser`, no extra dependencies.
 */

export type Bullet = {
	/** Position within the description, used to map selections back. */
	index: number;
	/** Plain text content, used for scoring and preview. */
	text: string;
};

type SegmentationMode = "li" | "p" | "whole";

const segment = (html: string): { doc: Document; mode: SegmentationMode; nodes: Element[] } => {
	const doc = new DOMParser().parseFromString(html, "text/html");

	const listItems = [...doc.querySelectorAll("li")];
	if (listItems.length > 0) return { doc, mode: "li", nodes: listItems };

	const paragraphs = [...doc.body.children].filter(
		(child) => child.tagName === "P" && (child.textContent ?? "").trim().length > 0,
	);
	if (paragraphs.length > 1) return { doc, mode: "p", nodes: paragraphs };

	return { doc, mode: "whole", nodes: [] };
};

/** Extracts bullets from a description's HTML. */
export const parseBullets = (html: string): Bullet[] => {
	const { doc, mode, nodes } = segment(html);

	if (mode === "whole") {
		const text = (doc.body.textContent ?? "").trim();
		return text.length > 0 ? [{ index: 0, text }] : [];
	}

	return nodes
		.map((node, index) => ({ index, text: (node.textContent ?? "").trim() }))
		.filter((bullet) => bullet.text.length > 0);
};

/**
 * Rebuilds a description keeping only the bullets at `keepIndexes`. Operates
 * on the original DOM, so all inline formatting (bold, links, …) survives and
 * document order is preserved. Lists left empty by the removal are dropped.
 */
export const rebuildDescription = (html: string, keepIndexes: ReadonlySet<number>): string => {
	const { doc, mode, nodes } = segment(html);

	if (mode === "whole") return keepIndexes.has(0) ? html : "";

	for (const [index, node] of nodes.entries()) {
		if (!keepIndexes.has(index)) node.remove();
	}

	for (const list of doc.body.querySelectorAll("ul, ol")) {
		if (!list.querySelector("li")) list.remove();
	}

	return doc.body.innerHTML;
};
