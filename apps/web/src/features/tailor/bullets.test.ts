// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { parseBullets, rebuildDescription } from "./bullets";

const listHtml =
	"<p>Intro paragraph.</p><ul><li>Built <strong>APIs</strong> in Python</li><li>Led a team of 4</li><li>Migrated to Kubernetes</li></ul>";

describe("parseBullets", () => {
	it("extracts li elements with their text", () => {
		const bullets = parseBullets(listHtml);
		expect(bullets).toHaveLength(3);
		expect(bullets[0]).toEqual({ index: 0, text: "Built APIs in Python" });
		expect(bullets[2]?.text).toBe("Migrated to Kubernetes");
	});

	it("falls back to paragraphs when there is no list", () => {
		const bullets = parseBullets("<p>First achievement.</p><p>Second achievement.</p>");
		expect(bullets).toHaveLength(2);
		expect(bullets[1]?.text).toBe("Second achievement.");
	});

	it("treats a single paragraph as one bullet", () => {
		const bullets = parseBullets("<p>Only one thing.</p>");
		expect(bullets).toEqual([{ index: 0, text: "Only one thing." }]);
	});

	it("returns nothing for empty descriptions", () => {
		expect(parseBullets("")).toEqual([]);
		expect(parseBullets("<p></p>")).toEqual([]);
	});
});

describe("rebuildDescription", () => {
	it("keeps only selected bullets, preserving inline formatting and order", () => {
		const html = rebuildDescription(listHtml, new Set([0, 2]));
		expect(html).toContain("<strong>APIs</strong>");
		expect(html).toContain("Migrated to Kubernetes");
		expect(html).not.toContain("Led a team");
		expect(html).toContain("Intro paragraph.");
		expect(html.indexOf("APIs")).toBeLessThan(html.indexOf("Kubernetes"));
	});

	it("drops lists that end up empty", () => {
		const html = rebuildDescription("<ul><li>One</li></ul><ul><li>Two</li></ul>", new Set([1]));
		expect(html).not.toContain("One");
		expect(html).toContain("Two");
		expect(html.match(/<ul>/g)).toHaveLength(1);
	});

	it("round-trips with parseBullets indexes", () => {
		const bullets = parseBullets(listHtml);
		const keepLast = new Set([bullets.at(-1)?.index ?? -1]);
		const html = rebuildDescription(listHtml, keepLast);
		expect(parseBullets(html).map((bullet) => bullet.text)).toEqual(["Migrated to Kubernetes"]);
	});
});
