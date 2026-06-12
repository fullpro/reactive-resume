// @vitest-environment happy-dom
import type { ResumeData } from "@reactive-resume/schema/resume/data";
import { describe, expect, it } from "vitest";
import { defaultResumeData } from "@reactive-resume/schema/resume/default";
import { applyTailoring, tailorResume } from "./tailor";

const bullets = (items: string[]) => `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;

const fixture = (): ResumeData => {
	const data = structuredClone(defaultResumeData);
	data.sections.experience.items = [
		{
			id: "exp-1",
			hidden: false,
			company: "Acme",
			position: "Backend Engineer",
			location: "Pune",
			period: "2021 — Present",
			website: { url: "", label: "", inlineLink: false },
			description: bullets([
				"Built REST APIs in Python and Django serving 1M requests/day",
				"Optimized PostgreSQL queries cutting p95 latency by 40%",
				"Organized the annual team offsite and onboarding buddy program",
				"Deployed services on Kubernetes with CI/CD pipelines",
				"Wrote internal wiki documentation for the holiday calendar",
			]),
			roles: [],
		},
	];
	data.sections.projects.items = [
		{
			id: "proj-1",
			hidden: false,
			name: "Data Platform",
			period: "2023",
			website: { url: "", label: "", inlineLink: false },
			description: bullets([
				"Streamed events through Kafka into a Snowflake warehouse",
				"Painted the office mural for the culture committee",
			]),
		},
	];
	return data;
};

const jd = `Senior Backend Engineer
We need experience with Python, Django, PostgreSQL, Kafka and Kubernetes.`;

describe("tailorResume", () => {
	it("selects the JD-relevant bullets and skips the noise", () => {
		const result = tailorResume(fixture(), jd, { topN: 3, minKeep: 1, includeProjects: true, includeRoles: true });

		const experience = result.items.find((item) => item.itemId === "exp-1");
		expect(experience).toBeDefined();
		const selected = experience?.bullets.filter((bullet) => bullet.selected).map((bullet) => bullet.text) ?? [];
		expect(selected).toHaveLength(3);
		expect(selected.join(" ")).toContain("Python");
		expect(selected.join(" ")).toContain("PostgreSQL");
		expect(selected.join(" ")).toContain("Kubernetes");
		expect(selected.join(" ")).not.toContain("offsite");

		const project = result.items.find((item) => item.itemId === "proj-1");
		const projectSelected = project?.bullets.filter((bullet) => bullet.selected) ?? [];
		expect(projectSelected.map((bullet) => bullet.text).join(" ")).toContain("Kafka");
	});

	it("pads selections up to minKeep when nothing matches", () => {
		const result = tailorResume(fixture(), "Pastry chef wanted for artisanal bakery", {
			topN: 3,
			minKeep: 2,
			includeProjects: false,
			includeRoles: true,
		});
		const experience = result.items.find((item) => item.itemId === "exp-1");
		expect(experience?.bullets.filter((bullet) => bullet.selected)).toHaveLength(2);
	});

	it("can exclude projects", () => {
		const result = tailorResume(fixture(), jd, { topN: 3, minKeep: 1, includeProjects: false, includeRoles: true });
		expect(result.items.some((item) => item.sectionKey === "projects")).toBe(false);
	});
});

describe("applyTailoring", () => {
	it("produces a tailored copy and leaves the master untouched", () => {
		const master = fixture();
		const result = tailorResume(master, jd, { topN: 2, minKeep: 1, includeProjects: true, includeRoles: true });
		const tailored = applyTailoring(master, result.items);

		const masterDescription = master.sections.experience.items[0]?.description ?? "";
		const tailoredDescription = tailored.sections.experience.items[0]?.description ?? "";

		expect(masterDescription).toContain("offsite");
		expect(tailoredDescription).not.toContain("offsite");
		expect((tailoredDescription.match(/<li>/g) ?? []).length).toBe(2);
	});

	it("honors manual selection overrides", () => {
		const master = fixture();
		const result = tailorResume(master, jd, { topN: 2, minKeep: 1, includeProjects: false, includeRoles: true });
		const experience = result.items.find((item) => item.itemId === "exp-1");
		for (const bullet of experience?.bullets ?? []) {
			bullet.selected = bullet.text.includes("offsite");
		}

		const tailored = applyTailoring(master, result.items);
		const description = tailored.sections.experience.items[0]?.description ?? "";
		expect(description).toContain("offsite");
		expect(description).not.toContain("Python");
	});
});
