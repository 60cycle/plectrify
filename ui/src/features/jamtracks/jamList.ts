import { EMPTY_JAM_LIST, normalizeJamList, type JamList } from '../../lib/engine/jamTracks';

let loading: Promise<JamList> | undefined;

/**
 * The shipped list, read once per launch and only when the panel is first
 * opened: it is the largest thing in the bundle that most sessions never need,
 * so it is a chunk of its own rather than part of the start-up script. An
 * import rather than a `fetch`, because a script chunk loads the same way in
 * every web view the app runs in.
 *
 * This is the one place that knows where the list comes from.
 */
export function loadJamList(): Promise<JamList> {
  loading ??= import('./jam-tracks.json').then(
    (module) => normalizeJamList(module.default),
    () => {
      // Not remembered, so opening the panel again tries again.
      loading = undefined;
      return EMPTY_JAM_LIST;
    },
  );
  return loading;
}
