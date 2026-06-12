import type { TailorResult } from "@/features/tailor/tailor";
import type { RouterInput } from "@/libs/orpc/client";
import { t } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import { TargetIcon } from "@phosphor-icons/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import z from "zod";
import { Button } from "@reactive-resume/ui/components/button";
import { Checkbox } from "@reactive-resume/ui/components/checkbox";
import { Input } from "@reactive-resume/ui/components/input";
import { Label } from "@reactive-resume/ui/components/label";
import { Separator } from "@reactive-resume/ui/components/separator";
import { Slider } from "@reactive-resume/ui/components/slider";
import { Spinner } from "@reactive-resume/ui/components/spinner";
import { Switch } from "@reactive-resume/ui/components/switch";
import { Textarea } from "@reactive-resume/ui/components/textarea";
import { slugify } from "@reactive-resume/utils/string";
import { Combobox } from "@/components/ui/combobox";
import { ItemCard } from "@/features/tailor/components/item-card";
import { KeywordChips } from "@/features/tailor/components/keyword-chips";
import { guessJobTitleAndCompany } from "@/features/tailor/keywords";
import { applyTailoring, defaultTailorOptions, tailorResume } from "@/features/tailor/tailor";
import { getResumeErrorMessage } from "@/libs/error-message";
import { client, orpc } from "@/libs/orpc/client";
import { DashboardHeader } from "./-components/header";

const searchSchema = z.object({
	resumeId: z.string().optional(),
});

export const Route = createFileRoute("/dashboard/tailor")({
	component: RouteComponent,
	validateSearch: searchSchema,
});

const MASTER_TAG = "master";

function RouteComponent() {
	const { resumeId: searchResumeId } = Route.useSearch();
	const navigate = useNavigate();

	const { data: resumes } = useQuery(orpc.resume.list.queryOptions());

	const [selectedId, setSelectedId] = useState<string | undefined>(searchResumeId);
	const [jobDescription, setJobDescription] = useState("");
	const [topN, setTopN] = useState(defaultTailorOptions.topN);
	const [minKeep, setMinKeep] = useState(defaultTailorOptions.minKeep);
	const [includeProjects, setIncludeProjects] = useState(defaultTailorOptions.includeProjects);
	const [result, setResult] = useState<TailorResult | null>(null);
	const [name, setName] = useState("");
	const [useAiRerank, setUseAiRerank] = useState(false);

	const { data: aiProviders } = useQuery(orpc.aiProviders.list.queryOptions());
	const hasRunnableAiProvider = useMemo(
		() => (aiProviders ?? []).some((provider) => provider.enabled && provider.testStatus === "success"),
		[aiProviders],
	);

	// Prefer the resume tagged "master" when nothing was chosen explicitly.
	const resumeId = useMemo(() => {
		if (selectedId) return selectedId;
		const master = resumes?.find((resume) => resume.tags.includes(MASTER_TAG));
		return master?.id ?? resumes?.[0]?.id;
	}, [selectedId, resumes]);

	const { data: resume } = useQuery({
		...orpc.resume.getById.queryOptions({ input: { id: resumeId ?? "" } }),
		enabled: Boolean(resumeId),
	});

	const resumeOptions = useMemo(() => (resumes ?? []).map((item) => ({ value: item.id, label: item.name })), [resumes]);

	const { mutate: rerankWithAi, isPending: isReranking } = useMutation({
		mutationFn: (payload: RouterInput["tailor"]["rerank"]) => client.tailor.rerank(payload),
	});

	const applyAiSelection = (selections: { itemId: string; selectedBulletIds: string[] }[]) => {
		setResult((previous) => {
			if (!previous) return previous;
			const byItem = new Map(selections.map((selection) => [selection.itemId, selection.selectedBulletIds]));
			const items = previous.items.map((item, index) => {
				const selectedIds = byItem.get(String(index));
				if (!selectedIds) return item;
				const keep = new Set(selectedIds.map(Number));
				// Pad with the best local-scored bullets to honor minKeep.
				const ranked = [...item.bullets].sort((a, b) => b.score - a.score || a.index - b.index);
				for (const bullet of ranked) {
					if (keep.size >= Math.min(minKeep, item.bullets.length)) break;
					keep.add(bullet.index);
				}
				return { ...item, bullets: item.bullets.map((bullet) => ({ ...bullet, selected: keep.has(bullet.index) })) };
			});
			return { ...previous, items };
		});
	};

	const onAnalyze = () => {
		if (!resume) return;
		const analysis = tailorResume(resume.data, jobDescription, {
			topN,
			minKeep,
			includeProjects,
			includeRoles: true,
		});
		setResult(analysis);
		setName(guessJobTitleAndCompany(jobDescription).suggestedName);

		if (useAiRerank && hasRunnableAiProvider && analysis.items.length > 0) {
			const toastId = toast.loading(t`Re-ranking bullets with AI...`);
			rerankWithAi(
				{
					jobDescription,
					topN,
					items: analysis.items.map((item, index) => ({
						itemId: String(index),
						label: item.label.slice(0, 200),
						bullets: item.bullets.map((bullet) => ({ id: String(bullet.index), text: bullet.text.slice(0, 600) })),
					})),
				},
				{
					onSuccess: (response) => {
						applyAiSelection(response.items);
						toast.success(t`Bullets re-ranked with AI.`, { id: toastId });
					},
					onError: () => {
						toast.error(t`AI re-rank failed — keeping the keyword-based selection.`, { id: toastId });
					},
				},
			);
		}
	};

	const onToggleBullet = (itemIndex: number, bulletIndex: number) => {
		setResult((previous) => {
			if (!previous) return previous;
			const items = previous.items.map((item, index) =>
				index === itemIndex
					? {
							...item,
							bullets: item.bullets.map((bullet) =>
								bullet.index === bulletIndex ? { ...bullet, selected: !bullet.selected } : bullet,
							),
						}
					: item,
			);
			return { ...previous, items };
		});
	};

	const { mutate: createTailoredResume, isPending } = useMutation({
		mutationFn: async () => {
			if (!resume || !result) throw new Error("Nothing to create");
			const data = applyTailoring(resume.data, result.items);
			const id = await client.resume.import({ data });
			const resumeName = name.trim() || t`Tailored Resume`;
			await client.resume.update({ id, name: resumeName, slug: slugify(resumeName), tags: ["tailored"] });
			return id;
		},
		onSuccess: (id) => {
			toast.success(t`Your tailored resume has been created.`);
			void navigate({ to: "/builder/$resumeId", params: { resumeId: id } });
		},
		onError: (error) => {
			toast.error(getResumeErrorMessage(error));
		},
	});

	const canAnalyze = Boolean(resume) && jobDescription.trim().length > 0;

	return (
		<div className="mx-auto max-w-3xl space-y-4">
			<DashboardHeader icon={TargetIcon} title={t`Tailor to Job`} />

			<Separator />

			<div className="space-y-2">
				<Label htmlFor="tailor-resume">
					<Trans>Master resume</Trans>
				</Label>
				<Combobox
					value={resumeId ?? ""}
					options={resumeOptions}
					placeholder={t`Select a resume`}
					onValueChange={(value) => {
						if (!value) return;
						setSelectedId(value);
						setResult(null);
					}}
				/>
				<p className="text-muted-foreground text-xs">
					<Trans>Tip: tag your resume with "master" to preselect it here.</Trans>
				</p>
			</div>

			<div className="space-y-2">
				<Label htmlFor="tailor-jd">
					<Trans>Job description</Trans>
				</Label>
				<Textarea
					id="tailor-jd"
					value={jobDescription}
					placeholder={t`Paste the job description here...`}
					className="min-h-48"
					onChange={(event) => {
						setJobDescription(event.target.value);
					}}
				/>
			</div>

			<div className="flex flex-wrap items-end gap-x-8 gap-y-4">
				<div className="min-w-48 space-y-2">
					<Label>
						<Trans>Bullets per experience: {topN}</Trans>
					</Label>
					<Slider
						min={1}
						max={10}
						step={1}
						value={[topN]}
						onValueChange={(value) => {
							setTopN(Array.isArray(value) ? (value[0] ?? topN) : value);
						}}
					/>
				</div>

				<div className="min-w-48 space-y-2">
					<Label>
						<Trans>Minimum to keep: {minKeep}</Trans>
					</Label>
					<Slider
						min={0}
						max={5}
						step={1}
						value={[minKeep]}
						onValueChange={(value) => {
							setMinKeep(Array.isArray(value) ? (value[0] ?? minKeep) : value);
						}}
					/>
				</div>

				<div className="flex items-center gap-x-2 pb-1">
					<Checkbox
						id="tailor-include-projects"
						checked={includeProjects}
						onCheckedChange={(checked) => {
							setIncludeProjects(checked === true);
						}}
					/>
					<label htmlFor="tailor-include-projects" className="cursor-pointer text-sm">
						<Trans>Include projects</Trans>
					</label>
				</div>

				{hasRunnableAiProvider && (
					<div className="flex items-center gap-x-2 pb-1">
						<Switch id="tailor-ai-rerank" checked={useAiRerank} onCheckedChange={setUseAiRerank} />
						<label htmlFor="tailor-ai-rerank" className="cursor-pointer text-sm">
							<Trans>AI re-rank</Trans>
						</label>
					</div>
				)}

				<Button disabled={!canAnalyze || isReranking} onClick={onAnalyze}>
					{isReranking && <Spinner />}
					<Trans>Analyze</Trans>
				</Button>
			</div>

			{result && (
				<div className="space-y-4 pt-2">
					<Separator />

					<KeywordChips terms={result.terms} />

					{result.items.length === 0 && (
						<p className="text-muted-foreground text-sm">
							<Trans>No experience or project bullets were found in this resume.</Trans>
						</p>
					)}

					{result.items.map((item, index) => (
						<ItemCard
							key={`${item.itemId}-${item.roleId ?? "base"}`}
							item={item}
							onToggleBullet={(bulletIndex) => {
								onToggleBullet(index, bulletIndex);
							}}
						/>
					))}

					{result.items.length > 0 && (
						<div className="flex flex-wrap items-end gap-x-4 gap-y-2">
							<div className="min-w-64 flex-1 space-y-2">
								<Label htmlFor="tailor-name">
									<Trans>Tailored resume name</Trans>
								</Label>
								<Input
									id="tailor-name"
									value={name}
									onChange={(event) => {
										setName(event.target.value);
									}}
								/>
							</div>

							<Button
								disabled={isPending}
								onClick={() => {
									createTailoredResume();
								}}
							>
								{isPending && <Spinner />}
								<Trans>Create tailored resume</Trans>
							</Button>
						</div>
					)}
				</div>
			)}
		</div>
	);
}
