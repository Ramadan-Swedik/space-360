import { cn } from "@space-360/ui/lib/utils";
import { Ban, Check, Clock3, type LucideIcon, Users } from "lucide-react";
import { type CSSProperties, useState } from "react";
import { useTranslation } from "react-i18next";

import type { DayBooking } from "@/features/bookings/queries";
import { formatLibyaTime } from "@/lib/libya-time";

import {
	type DrawnFloor,
	drawnFloors,
	type PlaceState,
	placeState,
	type Slot,
	undrawnFloors,
} from "./map-state";
import type { Space } from "./queries";

// Each plan's viewBox, in its own units (10 cm). A test checks these
// against the SVG files, so a redrawn plan can't drift from its places.
export const PLAN_SIZES: Record<string, { width: number; height: number }> = {
	"maps/floor-2.svg": { width: 247, height: 194 },
};

// Every state has its own mark as well as its colour: stripes, an icon or
// a dashed edge, so it reads without colour too.
const LOOK: Record<PlaceState, { className: string; icon?: LucideIcon }> = {
	free: { className: "bg-background border-foreground/70 hover:bg-accent" },
	partly: {
		className: "bg-background border-foreground/70 hover:bg-accent",
		icon: Clock3,
	},
	taken: {
		className: "bg-muted text-muted-foreground border-muted-foreground/60",
	},
	yours: {
		className: "bg-primary text-primary-foreground border-primary",
		icon: Check,
	},
	closed: {
		className: "bg-muted/40 text-muted-foreground border-dashed",
		icon: Ban,
	},
};

const STRIPES: CSSProperties = {
	backgroundImage:
		"repeating-linear-gradient(135deg, color-mix(in oklab, var(--muted-foreground) 45%, transparent) 0 1px, transparent 1px 6px)",
};

// The 2D floor map: one floor at a time, its plan underneath and every
// place on it as a button. A tap on a place chooses it (onPick); a closed
// place can't be chosen. The plan never mirrors in Arabic, so the map is
// laid out left to right; the words around it follow the language.
export function FloorMap({
	spaces,
	day,
	slot,
	selectedId,
	onPick,
}: {
	spaces: Space[];
	day: DayBooking[];
	slot: Slot | undefined;
	selectedId: string;
	onPick: (space: Space) => void;
}) {
	const { t } = useTranslation();
	const floors = drawnFloors(spaces).filter((floor) => PLAN_SIZES[floor.plan]);
	const selected = spaces.find((space) => space.id === selectedId);
	const [level, setLevel] = useState<number>();
	const floor =
		floors.find((f) => f.level === level) ??
		floors.find((f) => f.level === selected?.floor.level) ??
		floors[0];
	const missing = undrawnFloors(spaces);
	if (!floor) return null;

	const stateText = (state: PlaceState) =>
		t(`map.state.${state === "free" && !slot ? "freeAllDay" : state}`);

	return (
		<section aria-label={t("map.label")} className="grid gap-2">
			{floors.length > 1 && (
				<fieldset className="m-0 flex gap-1 border-0 p-0">
					<legend className="sr-only">{t("map.floors")}</legend>
					{floors.map((f) => (
						<button
							key={f.level}
							type="button"
							aria-pressed={f.level === floor.level}
							onClick={() => setLevel(f.level)}
							className={cn(
								"border px-2 py-1 text-sm",
								f.level === floor.level &&
									"bg-foreground text-background border-foreground",
							)}
						>
							{f.name}
						</button>
					))}
				</fieldset>
			)}
			<Plan
				floor={floor}
				label={t("map.planOf", { floor: floor.name })}
				stateOf={(space) => placeState(space, day, slot)}
				stateText={stateText}
				selectedId={selectedId}
				onPick={onPick}
			/>
			<p className="text-muted-foreground text-xs sm:hidden">
				{t("map.scroll")}
			</p>
			<Key slot={slot} />
			<p aria-live="polite" className="text-sm">
				{selected && <Picked space={selected} day={day} />}
			</p>
			{missing.length > 0 && (
				<p className="text-muted-foreground text-xs">
					{t("map.notDrawn", { floors: missing.join(", ") })}
				</p>
			)}
		</section>
	);
}

function Plan({
	floor,
	label,
	stateOf,
	stateText,
	selectedId,
	onPick,
}: {
	floor: DrawnFloor;
	label: string;
	stateOf: (space: Space) => PlaceState;
	stateText: (state: PlaceState) => string;
	selectedId: string;
	onPick: (space: Space) => void;
}) {
	const { t } = useTranslation();
	const size = PLAN_SIZES[floor.plan] ?? { width: 1, height: 1 };
	const percent = (part: number, whole: number) => `${(part / whole) * 100}%`;

	return (
		// On a phone the plan keeps a readable width and scrolls sideways, so
		// every desk stays big enough to tap; pinch zoom works as on any page.
		<div dir="ltr" className="overflow-x-auto border">
			<fieldset
				className="relative m-0 min-w-[720px] border-0 p-0"
				style={{ aspectRatio: `${size.width} / ${size.height}` }}
			>
				<legend className="sr-only">{label}</legend>
				<img
					src={`/${floor.plan}`}
					alt=""
					className="absolute inset-0 size-full dark:invert"
				/>
				{floor.places.map((place) => {
					const state = stateOf(place);
					const look = LOOK[state];
					const Icon = look.icon;
					const chosen = place.id === selectedId;
					return (
						<button
							key={place.id}
							type="button"
							disabled={state === "closed"}
							aria-pressed={chosen}
							aria-label={t("map.place", {
								code: place.code,
								name: place.name,
								state: stateText(state),
							})}
							onClick={() => onPick(place)}
							className={cn(
								"focus-visible:ring-ring absolute flex flex-col items-center justify-center gap-0.5 border font-mono text-[10px] leading-none outline-none focus-visible:ring-2",
								look.className,
								chosen && "ring-foreground z-10 ring-2 ring-offset-1",
							)}
							style={{
								left: percent(place.mapX, size.width),
								top: percent(place.mapY, size.height),
								width: percent(place.mapW, size.width),
								height: percent(place.mapH, size.height),
								...(state === "taken" ? STRIPES : {}),
							}}
						>
							<span className={cn(state === "taken" && "line-through")}>
								{place.code}
							</span>
							{place.kind !== "seat" && (
								<span className="flex items-center gap-0.5">
									<Users className="size-2.5" aria-hidden />
									{place.capacity}
								</span>
							)}
							{Icon && <Icon className="size-2.5" aria-hidden />}
						</button>
					);
				})}
			</fieldset>
		</div>
	);
}

function Key({ slot }: { slot: Slot | undefined }) {
	const { t } = useTranslation();
	const states: PlaceState[] = slot
		? ["free", "taken", "yours", "closed"]
		: ["free", "partly", "yours", "closed"];
	return (
		<ul
			aria-label={t("map.key")}
			className="flex flex-wrap gap-x-4 gap-y-1 text-xs"
		>
			{states.map((state) => {
				const Icon = LOOK[state].icon;
				return (
					<li key={state} className="flex items-center gap-1.5">
						<span
							aria-hidden
							className={cn(
								"flex size-4 items-center justify-center border",
								LOOK[state].className,
							)}
							style={state === "taken" ? STRIPES : undefined}
						>
							{Icon && <Icon className="size-2.5" />}
						</span>
						{t(`map.state.${state === "free" && !slot ? "freeAllDay" : state}`)}
					</li>
				);
			})}
		</ul>
	);
}

// The chosen place in words, with the hours already held that day: other
// people's as taken, the member's own as theirs.
function Picked({ space, day }: { space: Space; day: DayBooking[] }) {
	const { t } = useTranslation();
	const held = day.filter((booking) => booking.spaceId === space.id);
	const times = (mine: boolean) =>
		held
			.filter((booking) => booking.mine === mine)
			.map(
				(booking) =>
					`${formatLibyaTime(booking.startsAt)}–${formatLibyaTime(booking.endsAt)}`,
			)
			.join(", ");
	const taken = times(false);
	const yours = times(true);
	return (
		<>
			{t("map.picked", { code: space.code, name: space.name })}
			{taken && ` ${t("map.takenAt", { times: taken })}`}
			{yours && ` ${t("map.yoursAt", { times: yours })}`}
		</>
	);
}
