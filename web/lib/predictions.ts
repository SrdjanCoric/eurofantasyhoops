// The one switch for predictions: win chances, match and player difficulty, projections, round picks,
// the game projection and expected price changes. While it is off the site shows only measured stats.
// The code, the data export and the tests for every prediction stay, so turning it on brings them back;
// the /projections/ route then also needs its folder renamed from app/(site)/_projections to app/(site)/projections.
// Imported by modules the build scripts run under Node, so it imports nothing.

/** Whether pages show predictions. Off: only measured stats and the break-even score. */
export const SHOW_PREDICTIONS: boolean = false;
