/**
 * Per-school feature switches — the arithmetic, kept pure so the unit tests
 * and the verification script can run it under plain node.
 *
 * A feature with no `SchoolFeatureSetting` row is on. Saving the monitor's
 * choices writes only the features whose state actually changes, so
 * `changedById`/`changedAt` always name the person who last switched that
 * feature, not whoever last pressed Save on the dialog.
 */

export type FeatureChange = { feature: string; enabled: boolean };

/**
 * What to write, given the features that may be switched, what is stored now
 * (`feature -> enabled`), and the features the monitor wants off. Keys outside
 * `switchable` are ignored; the caller refuses them before getting here.
 */
export function featureChanges(
  switchable: readonly string[],
  stored: ReadonlyMap<string, boolean>,
  wantedOff: readonly string[],
): FeatureChange[] {
  const off = new Set(wantedOff);

  return switchable.flatMap((feature) => {
    const enabled = !off.has(feature);
    const current = stored.get(feature) ?? true;

    return enabled === current ? [] : [{ feature, enabled }];
  });
}
