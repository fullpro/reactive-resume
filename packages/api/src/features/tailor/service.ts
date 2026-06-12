import { generateText, Output } from "ai";
import z from "zod";
import { aiProviderSchema } from "@reactive-resume/ai/types";
import { getModel } from "../ai/service";

export const rerankInputSchema = z.object({
	jobDescription: z.string().min(1).max(20_000).describe("The job description the resume is being tailored towards."),
	topN: z.number().int().min(1).max(10).describe("How many bullets to select per item."),
	items: z
		.array(
			z.object({
				itemId: z.string().min(1).describe("Opaque identifier of the experience/project item."),
				label: z.string().max(200).describe("Human-readable label, e.g. company and position."),
				bullets: z
					.array(
						z.object({
							id: z.string().min(1).describe("Opaque identifier of the bullet."),
							text: z.string().min(1).max(600).describe("Plain-text content of the bullet."),
						}),
					)
					.min(1)
					.max(20),
			}),
		)
		.min(1)
		.max(30),
});

export const rerankResultSchema = z.object({
	items: z.array(
		z.object({
			itemId: z.string().describe("The itemId this selection belongs to."),
			selectedBulletIds: z
				.array(z.string())
				.describe("Ids of the selected bullets, ordered from most to least relevant."),
		}),
	),
});

export type RerankInput = z.infer<typeof rerankInputSchema>;
export type RerankResult = z.infer<typeof rerankResultSchema>;

const aiCredentialsSchema = z.object({
	provider: aiProviderSchema,
	model: z.string().trim().min(1),
	apiKey: z.string().trim().min(1),
	baseURL: z.string().optional().default(""),
});

type RerankServiceInput = z.infer<typeof aiCredentialsSchema> & RerankInput;

const buildSystemPrompt = (topN: number): string =>
	[
		"You rank resume bullet points by how well they support an application for a specific job description.",
		"For every item in the input, select the bullet ids that are most relevant to the job description, ordered from most to least relevant.",
		`Select at most ${topN} bullet ids per item, fewer when an item has fewer relevant bullets.`,
		"Judge relevance semantically: matching responsibilities, technologies, domain, and seniority all count, not just literal keyword overlap.",
		"Only return ids that exist in the input. Never invent ids. Return every itemId from the input exactly once.",
	].join(" ");

async function rerank(input: RerankServiceInput): Promise<RerankResult> {
	const model = getModel(input);

	const result = await generateText({
		model,
		output: Output.object({ schema: rerankResultSchema }),
		messages: [
			{ role: "system", content: buildSystemPrompt(input.topN) },
			{
				role: "user",
				content: JSON.stringify({ jobDescription: input.jobDescription, items: input.items }, null, 2),
			},
		],
	});

	if (result.output == null) {
		throw new Error("AI returned no structured rerank output.");
	}

	const parsed = rerankResultSchema.parse(result.output);

	// Drop hallucinated ids/items so the client can trust the response.
	const validIds = new Map(input.items.map((item) => [item.itemId, new Set(item.bullets.map((bullet) => bullet.id))]));
	const items = parsed.items
		.filter((item) => validIds.has(item.itemId))
		.map((item) => ({
			itemId: item.itemId,
			selectedBulletIds: item.selectedBulletIds.filter((id) => validIds.get(item.itemId)?.has(id)).slice(0, input.topN),
		}));

	return { items };
}

export const tailorService = {
	rerank,
};
