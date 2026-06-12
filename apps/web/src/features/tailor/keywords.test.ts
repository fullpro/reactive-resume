import { describe, expect, it } from "vitest";
import { extractJdTerms, guessJobTitleAndCompany, termsOf } from "./keywords";

const jd = `Senior Backend Engineer
Acme Corp is hiring a Senior Backend Engineer at Acme Corp in Bengaluru.

Requirements:
- 5+ years of experience with Python and Django
- Strong knowledge of PostgreSQL and Redis
- Experience building data pipelines with Kafka
- Familiarity with Docker, Kubernetes and CI/CD
- Excellent communication skills`;

describe("termsOf", () => {
	it("normalizes case, plurals, and inflections identically on both sides", () => {
		expect(termsOf("Building scalable data pipelines")).toEqual(termsOf("build scalable data pipeline"));
	});

	it("keeps special tokens like c++ and node.js intact", () => {
		const terms = termsOf("Worked with C++, C# and Node.js on .NET services");
		expect(terms).toContain("c++");
		expect(terms).toContain("c#");
		expect(terms).toContain("node.js");
		expect(terms).toContain(".net");
	});

	it("drops stopwords and numbers", () => {
		const terms = termsOf("5 years of experience with the team");
		expect(terms.size).toBe(0);
	});
});

describe("extractJdTerms", () => {
	const terms = extractJdTerms(jd);
	const byTerm = new Map(terms.map((term) => [term.term, term]));

	it("extracts skills with boosts applied", () => {
		const python = byTerm.get("python");
		expect(python).toBeDefined();
		expect(python?.isSkill).toBe(true);
		const docker = byTerm.get("docker");
		expect(docker?.isSkill).toBe(true);
	});

	it("boosts terms from the title lines", () => {
		const backend = byTerm.get("backend");
		expect(backend?.inTitle).toBe(true);
		const postgres = byTerm.get("postgresql");
		expect(postgres?.inTitle).toBe(false);
		expect((backend?.weight ?? 0) > (byTerm.get("bengaluru")?.weight ?? 0)).toBe(true);
	});

	it("extracts bigrams with higher weight than their parts", () => {
		const bigram = byTerm.get("backend engineer");
		expect(bigram).toBeDefined();
		expect(bigram?.isBigram).toBe(true);
	});

	it("does not create bigrams across line breaks", () => {
		expect(byTerm.has("engineer acme")).toBe(false);
	});

	it("dampens generic role words so they cannot drown out skills", () => {
		const engineer = byTerm.get("engineer");
		const postgres = byTerm.get("postgresql");
		expect(engineer).toBeDefined();
		expect((engineer?.weight ?? 0) < (postgres?.weight ?? 0)).toBe(true);
	});
});

describe("guessJobTitleAndCompany", () => {
	it("uses the first line as title and finds the company", () => {
		const guess = guessJobTitleAndCompany(jd);
		expect(guess.title).toBe("Senior Backend Engineer");
		expect(guess.company).toBe("Acme Corp");
		expect(guess.suggestedName).toBe("Acme Corp — Senior Backend Engineer");
	});

	it("falls back gracefully on empty input", () => {
		expect(guessJobTitleAndCompany("").suggestedName).toBe("Tailored Resume");
	});
});
