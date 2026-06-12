import { ORPCError } from "@orpc/client";
import { AISDKError } from "ai";
import z from "zod";
import { protectedProcedure } from "../../context";
import { aiRequestRateLimit } from "../../middleware/rate-limit";
import { aiProvidersService } from "../ai-providers/service";
import { rerankInputSchema, rerankResultSchema, tailorService } from "./service";

function isInvalidAiBaseUrlError(error: unknown): boolean {
	return error instanceof Error && error.message === "INVALID_AI_BASE_URL";
}

function isCredentialEncryptionUnavailable(error: unknown): boolean {
	return error instanceof Error && error.message === "AI_CREDENTIAL_ENCRYPTION_UNAVAILABLE";
}

async function getRunnableProvider(userId: string, aiProviderId?: string) {
	const provider = aiProviderId
		? await aiProvidersService.getRunnableById({ id: aiProviderId, userId })
		: await aiProvidersService.getDefaultRunnable({ userId });

	if (!provider) throw new ORPCError("BAD_REQUEST", { message: "No tested AI provider is available." });

	return provider;
}

export const tailorRouter = {
	rerank: protectedProcedure
		.route({
			method: "POST",
			path: "/tailor/rerank",
			tags: ["Tailor"],
			operationId: "rerankTailorBullets",
			summary: "Rank resume bullets against a job description",
			description:
				"Uses AI to semantically rank curated bullet points per experience/project item against a job description, returning the most relevant bullet ids per item. Requires authentication and a tested AI provider.",
			successDescription: "Ranked bullet selections per item.",
		})
		.input(rerankInputSchema.extend({ aiProviderId: z.string().optional() }))
		.use(aiRequestRateLimit)
		.output(rerankResultSchema)
		.errors({
			BAD_GATEWAY: { message: "The AI provider returned an error or is unreachable.", status: 502 },
			BAD_REQUEST: { message: "The AI returned an improperly formatted structure.", status: 400 },
			PRECONDITION_FAILED: {
				message: "AI providers are unavailable because ENCRYPTION_SECRET is not configured.",
				status: 412,
			},
		})
		.handler(async ({ context, input }) => {
			try {
				const provider = await getRunnableProvider(context.user.id, input.aiProviderId);

				return await tailorService.rerank({
					provider: provider.provider,
					model: provider.model,
					apiKey: provider.apiKey,
					baseURL: provider.baseURL ?? "",
					jobDescription: input.jobDescription,
					topN: input.topN,
					items: input.items,
				});
			} catch (error) {
				if (isCredentialEncryptionUnavailable(error)) {
					throw new ORPCError("PRECONDITION_FAILED", {
						message: "AI providers are unavailable because ENCRYPTION_SECRET is not configured.",
					});
				}
				if (isInvalidAiBaseUrlError(error)) {
					throw new ORPCError("BAD_REQUEST", { message: "Invalid AI provider configuration." });
				}
				if (error instanceof AISDKError) {
					throw new ORPCError("BAD_GATEWAY", { message: "Could not reach the AI provider." });
				}
				throw error;
			}
		}),
};
