"use client";

// The eight locked blocks as the built pages place them: each asks for its member file once it is
// on the page (lib/member-file.ts) and, when the file arrives, turns it into the block's numbers
// with the block's own props function and the public facts the page handed it (lib/member-context.ts).
import { useMemo } from "react";
import ComparePage from "@/components/ComparePage";
import type { LockProps } from "@/components/LockedBlock";
import MatchComparison from "@/components/MatchComparison";
import PlayerShotMap from "@/components/PlayerShotMap";
import PlayerShotZones from "@/components/PlayerShotZones";
import PlayerTeammates from "@/components/PlayerTeammates";
import PricesPage from "@/components/PricesPage";
import ProjectionsPage from "@/components/ProjectionsPage";
import { PicksCard } from "@/components/RoundPreviewCards";
import { comparePageProps } from "@/lib/compare";
import { projectionProps, type ComparisonProps } from "@/lib/match-page";
import {
  imageFrom,
  type CompareSource,
  type PicksSource,
  type PricesSource,
  type ProjectionsSource,
  type ShotsSource,
  type TeammatesSource,
} from "@/lib/member-context";
import { useMemberFile } from "@/lib/member-file";
import type { MemberView } from "@/lib/member-state";
import { pricesPageProps } from "@/lib/prices";
import { projectionsPageProps } from "@/lib/projections";
import { pickLists, type CardClub } from "@/lib/round-preview-cards";
import { shotMapProps } from "@/lib/shot-map";
import { shotZonesProps } from "@/lib/shot-zones";
import type { CompareData, GameProjectionsData, PricesData, ProjectionsData, RoundPicksData, ShotsFile, OnOffFile } from "@/lib/site-data";
import { teammatesProps } from "@/lib/teammates";

/**
 * The block's numbers once its file has arrived, else null, with the view the block shows meanwhile.
 * `make` returns null for a file that holds nothing for this block (the block's "no data" state); a
 * file `make` cannot read shows as a failed load.
 */
function useMemberData<T>(file: string, lock: LockProps, make: (raw: unknown) => T | null): { data: T | null; view: MemberView } {
  const view = useMemberFile(file, lock.access);
  const made = useMemo(() => {
    if (view.state.kind !== "ready") return null;
    try {
      return { data: make(view.state.data) };
    } catch {
      return { data: undefined };
    }
    // `make` is rebuilt every render; only a new answer changes what it makes.
  }, [view.state]);
  if (made === null) return { data: null, view };
  if (made.data === undefined) return { data: null, view: { state: { kind: "failed" }, retry: view.retry } };
  if (made.data === null) return { data: null, view: { state: { kind: "empty" }, retry: view.retry } };
  return { data: made.data, view };
}

export function CompareBlock({ lock, source }: { lock: LockProps; source: CompareSource }) {
  const { data, view } = useMemberData("compare.json", lock, (raw) => comparePageProps(source.data, raw as CompareData, imageFrom(source.images)));
  return <ComparePage lock={lock} data={data} view={view} />;
}

export function ProjectionsBlock({ lock, intro, source }: { lock: LockProps; intro: string; source: ProjectionsSource }) {
  const { data, view } = useMemberData("projections.json", lock, (raw) =>
    projectionsPageProps(source.data, raw as ProjectionsData, imageFrom(source.images)),
  );
  return <ProjectionsPage lock={lock} intro={intro} data={data} view={view} />;
}

export function PricesBlock({ lock, lead, asOf, source }: { lock: LockProps; lead: string; asOf: string | null; source: PricesSource }) {
  const { data, view } = useMemberData("prices.json", lock, (raw) => pricesPageProps(source.data, raw as PricesData, imageFrom(source.images)));
  return <PricesPage lock={lock} lead={lead} asOf={asOf} data={data} view={view} />;
}

export function PicksBlock({ lock, source }: { lock: LockProps; source: PicksSource }) {
  const { data, view } = useMemberData("round-picks.json", lock, (raw) => {
    const clubs = new Map(source.clubs.map((c) => [c.code, c]));
    const club = (code: string): CardClub => {
      const found = clubs.get(code);
      if (!found) throw new Error(`member/round-picks.json names club ${code}, which clubs.json does not hold`);
      return found;
    };
    return pickLists(source.people, raw as RoundPicksData, club, source.clubs.length);
  });
  return <PicksCard lock={lock} lists={data} view={view} />;
}

/** The Comparison tab with its "Game projection" card, which asks for member/game-projections.json only when the card is on the page. */
export function MatchComparisonBlock({ comparison, projectionLock, gameId }: { comparison: ComparisonProps; projectionLock: LockProps; gameId: string }) {
  if (comparison.projection === null || comparison.projection.numbers !== null) return <MatchComparison {...comparison} projectionLock={projectionLock} />;
  return <LoadedProjection comparison={comparison} projectionLock={projectionLock} gameId={gameId} />;
}

function LoadedProjection({ comparison, projectionLock, gameId }: { comparison: ComparisonProps; projectionLock: LockProps; gameId: string }) {
  const { data, view } = useMemberData("game-projections.json", projectionLock, (raw) => {
    const entry = (raw as GameProjectionsData).games.find((g) => g.id === gameId);
    return entry ? projectionProps(entry) : null;
  });
  return <MatchComparison {...comparison} projection={{ numbers: data }} projectionLock={projectionLock} projectionView={view} />;
}

export function ShotMapBlock({ lock, source }: { lock: LockProps; source: ShotsSource }) {
  const { data, view } = useMemberData(source.file, lock, (raw) => shotMapProps(raw as ShotsFile, source.season));
  return <PlayerShotMap lock={lock} season={source.season} data={data} view={view} />;
}

export function ShotZonesBlock({ lock, source }: { lock: LockProps; source: ShotsSource }) {
  const { data, view } = useMemberData(source.file, lock, (raw) => shotZonesProps((raw as ShotsFile).zones));
  return <PlayerShotZones lock={lock} data={data} view={view} />;
}

export function TeammatesBlock({ lock, source }: { lock: LockProps; source: TeammatesSource }) {
  const { data, view } = useMemberData(source.file, lock, (raw) =>
    teammatesProps(raw as OnOffFile, source.data, source.surname, imageFrom(source.images)),
  );
  return <PlayerTeammates lock={lock} data={data} view={view} surname={source.surname} />;
}
