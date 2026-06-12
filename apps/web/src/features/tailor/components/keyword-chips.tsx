import type { JdTerm } from "../keywords";
import { Trans } from "@lingui/react/macro";
import { Badge } from "@reactive-resume/ui/components/badge";

const MAX_CHIPS = 30;

type KeywordChipsProps = {
	terms: readonly JdTerm[];
};

export function KeywordChips({ terms }: KeywordChipsProps) {
	const top = terms.slice(0, MAX_CHIPS);
	if (top.length === 0) return null;

	return (
		<div className="space-y-2">
			<p className="font-medium text-muted-foreground text-sm">
				<Trans>Extracted keywords</Trans>
			</p>
			<div className="flex flex-wrap gap-1.5">
				{top.map((term) => (
					<Badge
						key={term.term}
						variant={term.isSkill ? "default" : term.inTitle ? "secondary" : "outline"}
						title={`weight ${term.weight.toFixed(2)} · tf ${term.tf}`}
					>
						{term.term}
					</Badge>
				))}
			</div>
		</div>
	);
}
