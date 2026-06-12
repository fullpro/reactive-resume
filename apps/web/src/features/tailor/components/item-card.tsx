import type { ItemReport } from "../tailor";
import { Trans } from "@lingui/react/macro";
import { Badge } from "@reactive-resume/ui/components/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@reactive-resume/ui/components/card";
import { Checkbox } from "@reactive-resume/ui/components/checkbox";
import { cn } from "@reactive-resume/utils/style";

const MAX_TERM_CHIPS = 4;

type ItemCardProps = {
	item: ItemReport;
	onToggleBullet: (bulletIndex: number) => void;
};

export function ItemCard({ item, onToggleBullet }: ItemCardProps) {
	const selectedCount = item.bullets.filter((bullet) => bullet.selected).length;

	return (
		<Card>
			<CardHeader>
				<CardTitle className="flex items-center justify-between gap-x-2 text-base">
					<span>{item.label || <Trans>Untitled</Trans>}</span>
					<span className="shrink-0 font-normal text-muted-foreground text-xs">
						{selectedCount} / {item.bullets.length}
					</span>
				</CardTitle>
			</CardHeader>
			<CardContent className="space-y-2.5">
				{item.bullets.map((bullet) => {
					const checkboxId = `bullet-${item.itemId}-${item.roleId ?? "base"}-${bullet.index}`;

					return (
						<div
							key={bullet.index}
							className={cn(
								"flex items-start gap-x-3 rounded-md border p-2.5 transition-colors",
								bullet.selected ? "border-primary/40 bg-primary/5" : "border-border opacity-70",
							)}
						>
							<Checkbox
								id={checkboxId}
								className="mt-0.5"
								checked={bullet.selected}
								onCheckedChange={() => {
									onToggleBullet(bullet.index);
								}}
							/>
							<span className="min-w-0 flex-1 space-y-1">
								<label htmlFor={checkboxId} className="block cursor-pointer text-sm leading-snug">
									{bullet.text}
								</label>
								<span className="flex flex-wrap items-center gap-1">
									<Badge variant={bullet.score > 0 ? "secondary" : "ghost"}>{bullet.score.toFixed(1)}</Badge>
									{bullet.matchedTerms.slice(0, MAX_TERM_CHIPS).map((term) => (
										<Badge key={term} variant="outline">
											{term}
										</Badge>
									))}
									{bullet.matchedTerms.length > MAX_TERM_CHIPS && (
										<span className="text-muted-foreground text-xs">
											+{bullet.matchedTerms.length - MAX_TERM_CHIPS}
										</span>
									)}
								</span>
							</span>
						</div>
					);
				})}
			</CardContent>
		</Card>
	);
}
