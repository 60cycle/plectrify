# AGENTS.md — `Source/tone3000/`

Guidance for AI coding agents working in this folder. It continues the root
[AGENTS.md](../../AGENTS.md), which keeps a short summary of this slice and the
rules that hold everywhere; the reasoning lives here.

## TONE3000

Amp captures and impulse responses from the TONE3000 community, downloaded from
inside the app and saved as **ordinary patches**. A downloaded tone is not a new
kind of object: it lands in `patches/<id>.patch` like any other, appears in the
module drawer and in a module's patch menu, and is recalled by a rig with no
extra machinery. `Source/tone3000/` is the native slice; `ui/src/features/tone3000/`
is what little of it is on the page.

**Browsing happens on TONE3000, in a window of its own.** There is no in-app
catalogue — no tabs, no filters, no tone grid, no model picker. The Browse
button opens `Tone3000BrowserWindow` straight onto TONE3000's own pages (their
sign-in, their search, their filters, their audition players), and the tone the
user picks there comes back through the OAuth callback and is downloaded,
chosen and applied without another question. This *replaced* an in-app panel
that mirrored a fraction of their catalogue behind bounded list endpoints; the
mirror could never be as good as the real thing, and the one thing it added —
a step in between — was the thing to remove. What is left on the page is the
button, the partnership splash, and a small status card while a capture
downloads.

**The window reopens where it was left** — size, position and monitor, in
`state.json`, checked against the displays attached *now*
(`Tone3000WindowState::place`, tested without a screen) so a window saved on a
monitor since unplugged is centred rather than opened off the desktop. Bounds
are read from the *peer* and polled once a second as well as taken from
`moved`/`resized`, because a natively-dragged title bar on Windows reached
neither hook, and the destructor sets `tearingDown` before anything else because
tearing the content down resizes the window and that resize was being saved as
a 128×128 stub.

**The window is hidden, not destroyed.** Closing it keeps the page alive, so
reopening in the same session is instant and nothing is reconstructed — the
list, the search that was typed, the scroll position, all still there. Only
signing out destroys it (its profile holds that account's cookie). The one case
that cannot be resumed is a *picked* tone: that spends the flow's
`authorization_id`, so `flowSpent` sends the next showing through a fresh
authorization, and then back to where the user was. Keeping the page takes an
opt-in: JUCE's `WebBrowserComponent` default navigates a hidden browser to
`about:blank` and goes *back* through history when it is shown again, and for a
user who has not signed in yet the page behind it is the authorize URL — so
closing and reopening the window re-requested it and landed on "Error code: 9".
The browser options therefore carry `withKeepPageLoadedWhenBrowserIsHidden()`
on every platform, and `getCurrentUrl()` reads `about:blank` as no page. It
reads JUCE's `data:` error page the same way, so reopening after a load that
failed starts a fresh flow instead of showing the error again. On Linux a load
that was merely *replaced* used to end there too ("Load request cancelled"):
`juce-linux-webkit-cancelled-loads.patch` keeps that from counting as a failure.

**A fresh authorization always means a fresh window** (`openBrowserWindow`, the
only place one is constructed). A web view that has already carried one answers
the next with a bare **"Error code: 9"** page, so `goTo` is for moving around
*inside* a flow and nothing else. Two paths used to break that rule and are the
two ways the window came back wrong: a hidden window whose page WebView2 had
discarded was re-navigated to a fresh authorize URL (so a reopening showed
either an empty frame or the error), and `restartFlow` traded TONE3000's honest
"your session has expired" for the same code. Both now rebuild — the second
deferred through `MessageManager::callAsync`, since it fires from inside the
window's own page-load callback and would otherwise delete the object still
executing. Anything reached with no page in the view is a rebuild, never a
reload.

**And that place is restorable, because their URLs carry it.** A Select URL is
`/api/v1/select/tones/<slug-id>?authorization_id=…` or
`/api/v1/select?creators=akka5&authorization_id=…`: path and filters, plus one
single-use parameter. So what is stored (plain, in `state.json`, beside the
bounds) is the URL **with `authorization_id` stripped** — a page, not a
credential — and on the next opening it is re-attached to the authorization the
fresh flow hands out (`Tone3000SelectUrl`, pure and tested). Saving the URL
whole is what produced their "your session has expired" page every time.
`/api/v1/session-expired` is still watched for by name and answered by
`restartFlow`, once per opening so an expiry loop cannot rebuild the window under
the user. Scroll rides along with the place: sampled once a second through
`evaluateJavascript` (the only thing Plectrify ever asks their pages — one
number and one address, and this window has no native bridge, so nothing can
come the other way), and re-applied on arrival until the lazily-loaded grid is
long enough to accept it.

**But the place is read out of the document, not off the navigations**, because
their catalogue is a single-page app: every filter, and opening a tone, changes
the route from inside the page, and `pageFinishedLoading` fires for none of it.
Watching navigations alone, the window's idea of where it was stayed
`/api/v1/select` for a whole session of browsing — which is the main route it
kept reopening on after a download. So `location.href` rides the same poll as
the offset (`onSeen`), and **a tone's own page is deliberately never
remembered** (`Tone3000SelectUrl::isTonePlace`): it is where every download is
started from, so remembering it would reopen the window on the tone the user
already has rather than on the list they picked it from. Leaving it
unremembered is also what preserves that list's offset across a pick, since an
offset is only ever saved for the page being remembered. The other half of that
is `beginChase`, which every fresh flow calls *before* the view is replaced: the
new one arrives blank and at the top, the poll does not wait for it to land, and
its honest "/" and "0" would otherwise be written over the very place and offset
being restored. The chase ends by arriving — and by every way of deciding not to
go anywhere, since one that nothing can end would silence those reports for the
life of the window.

**A tone with several models is not a question.** They are the same capture at
different weights, and someone holding a guitar should not be asked to choose:
`Tone3000Library::chooseModel` picks — the asked-for architecture first (the
other generation may not load at all), then `standard` size (`xl` ranks last;
this runs in the audio callback), then the lowest id so two merged API pages
cannot change the answer. A model the user picked on TONE3000's own page comes
back on the callback and is never second-guessed.

**All of it is native, and that is not an implementation detail.** The page runs
from a local origin, so every API call would be cross-origin at TONE3000's
discretion; its file sandbox is the per-user root, while downloads must land in
the machine-wide content root; and an OAuth bearer token has no business in a
document that also hosts third-party plugin UIs. So C++ owns the network, the
tokens and the files, and TypeScript keeps exactly what it already owned — the
patch document. The page never sees a token, a model URL or a byte of model data.

**The one hole in the page's sandbox.** `tone3000/credentials.json` sits under
the per-user root, and `MainComponent::resolveAppFile` **refuses any path whose
first segment is `tone3000`** — the only deny in that sandbox. Everything else
under the app data directory is the page's own to read, write and delete; a
bearer credential is not.

**How a tone gets into the plugin.** Neural Amp Modeler does not serialise its
model, it serialises the model's *absolute path* and reloads from it. So loading
a tone is: capture the module's live state, rewrite two strings, apply it back
(`NamStateCodec`). Starting from the live state is why swapping tones keeps the
player's own gain, EQ and noise gate. With no module on screen the plugin is
instantiated off the graph for its factory state, which is why no template blob
has to be shipped and kept in step with NAM's version. That factory path is the
one place a tone starts fresh, so it also sets NAM's `NoiseGateActive` off on
that instance: the rig's gate already sits ahead of the chain. And it sets
`Slim` to 1: nearly every TONE3000 capture carries a small and a full network,
and NAM's default of 0 plays the small one (the full one costs two to three times
the CPU). It is also the
one place the user's **tone template** values land: "Save as my starting knobs" on a
NAM module stores its knob layout and where those knobs stand
(`AppSettings.tone3000TemplateKnobs` / `tone3000TemplateValues`), the page
states the values on every `tone3000Browse`, and `captureFactoryState` sets
them on the off-graph instance after those two. Not changed
plugin defaults, because Windows and macOS ship upstream's binary and a plain NAM
module keeps upstream's gate-on and Slim at 0. A swap on an existing module keeps that module's
gate and Slim, and a patch already on disk keeps what it saved.

`NamStateCodec` is the most delicate thing in the slice, and three details are
load-bearing: the state is wrapped in JUCE's binary-XML envelope *and* in
`MemoryBlock::toBase64Encoding`, which is **not** standard base64 (`<count>.<chars>`);
both length prefixes must be recomputed; and `getStateInformation` writes
`IComponent` **and** `IEditController`, applied in that order — so every element
carrying the marker is rewritten, or a stale path silently undoes the change.
It validates before it edits and returns `unsupportedLayout` rather than
producing a blob that would corrupt a plugin's state. **After bumping NAM, re-run
`ctest -R Plectrify.NamStateCodec` and load a tone by hand** (see step 7 of the
source-built-plugin procedure in `packaging/AGENTS.md`); `Tests/tone3000/NamStateProbe.cpp` drives the
real plugin and is deliberately not a CTest, because `ctest` must stay free of
third-party binaries.

**Downloads live at `<contentRoot>/tone3000/`**, named from ids alone —
`nam/<toneId>-<modelId>.nam`, `ir/<toneId>-<modelId>.wav`. The name is part of
the format: it is baked into every patch's plugin state, so a tone retitled
upstream must not move the file. It follows that a patch can be *repaired* on
another machine, or another operating system, by rewriting its paths to wherever
that machine keeps its downloads — something a shipped patch pack can never do.
This directory is deliberately **not** a package `installDir`: nothing in
`packaging/` may pick these files up. They are the user's own downloads under
TONE3000's terms, never Plectrify's to redistribute.

**An impulse response short of its padding is mended on disk** (`WavRepair`). A
WAV chunk of odd length must be followed by one padding byte, and some exporters
leave it out: Logic Pro does after the `data` chunk of a 24-bit mono file with
an odd number of samples, so the chunk behind it starts a byte early. Neural Amp
Modeler played such files until 0.8.0, whose reader walks every chunk first and
refuses them, and the tone then plays without its cabinet. Our Linux build of
the plugin retries such a file from memory, but Windows and macOS ship
upstream's binary, so the file itself is mended: a download while it is still
the partial (`Tone3000Client::downloadModel`), and the `ir/` folder once a
process at start-up, before any rack is restored (`Tone3000Service`). A repair
inserts the missing padding bytes and corrects the RIFF size and does nothing
else: every original byte stays, in order, and a file that does not read
cleanly once padded (cut-off audio, a size past the end of the file) is left as
it is. The name never changes, since patches hold it. Only this folder is
mended. An impulse response the user picked themselves is theirs, and on
Windows and macOS upstream's reader decides what it makes of it.
`NamStateProbe` makes such a file, reports whether the plugin at hand plays it
as exported, and checks that it plays the mended one.

**`architecture` is single-valued, and omitting it is not "all".** TONE3000 then
applies its legacy A1 + Custom selection and *excludes* A2 — which is what current
NAM captures are. Omitting it makes modern packs report no loadable models and
makes TONE3000's own Select flow answer "not supported". `/models` therefore
fetches both selections and merges by id, whichever generation is being browsed.

That single value is also why **the generation is a setting**
(`AppSettings.tone3000Architecture`, Settings → TONE3000): the Select flow
lists one at a time, so a tone only ever published as A1 cannot be found while
browsing for A2 (or for a Custom-only one). The page states it on every Browse
— `'2'` by default, `'1'` or `'custom'` when switched, each TONE3000's own value
and never omitted — and it is what the authorize URL and
`chooseModel` are given. A change cannot reuse the open window, whose flow was
authorized under the old filter, so `connect` rebuilds it through the fresh
path; and it drops the remembered place, a list read under the other filter.
The engine keeps the generation in `state.json` beside that place for the same
reason. Omitting it (TONE3000's legacy A1 + Custom selection) is deliberately
not offered: it adds nothing switching between A1 and Custom does not, and would
need a token of our own to say "send nothing".

**Plectrify ships non-commercial, so search is off.** TONE3000's free tier permits
only the OAuth prompt flows and the bounded list endpoints — `favorited`,
`downloaded`, `created`, `trending`, `latest`. `/tones/search` is outside it, and
a key being technically able to reach it is not permission: their terms say
access may be revoked for an integration that does not follow the guidelines.
That is why `probeApiAccess` makes no request — the old version asked
`/tones/search?page_size=1` to find out whether it could search, which was itself
the thing it needed permission for, on every sign-in.

Since browsing moved to TONE3000's own window this costs nothing: the user
searches the whole catalogue over there, with their own account, and the only
API calls Plectrify makes are the tone and model lookups behind a download.
`Tone3000State.apiAccess` (`none` / `prompt` / `full`) now says whether the
account is usable at all rather than which parts of a panel to show. A
commercial integration must still be **reviewed and signed off by TONE3000
before public launch**.

**Attribution is an obligation.** Every TONE3000 patch stores its creator,
licence and tone URL, and renders them on the drawer tile and in the patch menu,
with the T3K mark linking to the tone's page. The provenance also rides on the
**module** (`RackModule.tone3000`, set by `loadPatch` and cleared when an
ordinary patch is loaded over it), which is what lets a card credit its tone
without looking up a patch that may since have been renamed or deleted — and
what **seals** it: a module playing a TONE3000 tone offers no knob-mapping
editing, because every tone here is the same plugin with the same controls
in the same cells and the mapping arrives with the tone. The seal stops there —
the plugin's **own editor is offered like any other module's**. It was withheld
once, on the grounds that it is where a capture would be re-pointed by hand, but
it is also the only way to the rest of NAM (noise gate, the finer tone controls)
that the six mapped knobs do not reach, and re-pointing a capture is undone by
picking the tone again. Module-level editing — move, rename, colour, bypass,
patches — was never sealed either. A TONE3000
patch's drawer tile
shows the **tone's photograph** in place of the plugin picture every other
patch draws: they are all the same plugin, so its picture distinguishes
nothing, while the picture of the amp is what someone is actually choosing
between (it falls back to a placeholder if the image will not load). The record is built natively
(`describeProvenance`) because the page never sees a tone — its field names and
the patch document's are one contract, written in one place. Logo discipline is
theirs: the full TONE3000 wordmark at entry points (splash, drawer tile), the
compact T3K mark only afterwards, never both in one view.

**Configuration** lives in `CMakeLists.txt` as cache variables, mirroring
`PLECTRIFY_CATALOGUE_URL`: `PLECTRIFY_TONE3000_CLIENT_ID` (the *publishable*
key — it is meant to be embedded, authorises nothing on its own, and PKCE is what
proves a code may be redeemed), `PLECTRIFY_TONE3000_API`, and a redirect URI that
differs per configuration (`localhost` in Debug, `https://plectrify.com/oauth/tone3000`
in Release, prerendered in `site/`). The `t3k_cs_` **secret key is a server-side
credential Plectrify has no use for and must never carry** — every request is made
as the signed-in user, with their token, against their own rate limit.
