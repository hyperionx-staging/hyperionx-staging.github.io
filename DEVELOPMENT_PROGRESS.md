# HYPERIONX — Development progress

Upgrade programme: 10 controlled phases. Each phase runs on the `develop` branch, is tested,
documented here, and stops for approval. Nothing is merged to `main` (production) without explicit approval.

## Environments

| | Branch | Where it runs | Deploys automatically? |
|---|---|---|---|
| Production | `main` | https://arsenchik-cmd.github.io/workout-log/ (GitHub Pages) | Yes, on every push to `main` |
| Development | `develop` (and `phase-N/*` branches if needed) | Local test server only | No |

A push to `main` is a production deploy. Phase work is pushed only to `develop`.

## Baseline (before Phase 1)

- Checkpoint: branch `checkpoint/v73-baseline` → commit `a8ef147` (production `main` at the start). A local tag `checkpoint-v73-baseline` also exists; pushing tags is refused by this environment, so checkpoints are kept as branches.
- Service-worker cache version in production: `gym-v73`
- User data lives in the browser (`localStorage`, keys `gym.*`) and, when signed in with Google, in Firebase.
  Data is stored in kg regardless of the display unit. No phase may rename or drop these keys without a migration.

## Phase status

| Phase | Scope | Status | Checkpoint | Approved |
|---|---|---|---|---|
| 1 | Code audit and backup | Complete | `checkpoint/v73-baseline` | Approved 2026-12-23 |
| 2 | Bug fixes and system stability | Complete | `checkpoint/phase2-start` (before), `checkpoint/phase2-end` (after) | Approved for continued development only, not for production release |
| 2.1 | Final data-recovery verification | Complete | `checkpoint/phase2.1-start` = `3cbd105` (before), `checkpoint/phase2.1-end` = `aff6ef6` (after) | Approved for continued development only, not for production release |
| 3A | Premium UI/UX design proposal (no app changes) | Complete | `checkpoint/phase3a-start` = `b4c846f` (before), `checkpoint/phase3a-end`, `checkpoint/phase3a-review` = `08df094` (after) | Design direction approved with corrections (Phase 3B message) |
| 3B (foundations) | Design tokens, base components, mobile navigation and action dock | Complete on `develop`, waiting for approval. Active workout and other screens not started | `checkpoint/phase3b-start` = `08df094`, `-step1` = `af968b1`, `-step2` = `8a83061`, `-step3` = `fcfd989` | Pending |
| 3B QA correction 1 | Readiness status contradicted muscle recovery (ChatGPT QA on staging gym-v77) | Fixed on `develop` (gym-v78), staging updated, waiting for review | `checkpoint/phase3b-qa1-start` = `cb220d2` (before), `checkpoint/phase3b-qa1-fix` (after) | Pending |
| 3B step 4 | Active workout redesign: current-set card, steppers, Done set dock | Complete on `develop` (gym-v79), staging updated, waiting for QA | `checkpoint/phase3b-step4-start` = `36a1f90` (before), `checkpoint/phase3b-step4` (after) | Pending |
| 3B QA-2/QA-3 | Stale chip/volume after editing a done set; rest timer over the controls on short phones | Complete on `develop` (gym-v80), staging updated, waiting for QA | `checkpoint/phase3b-qa23-start` = `df9a5d2` (before), `checkpoint/phase3b-qa23` (after) | Pending |
| 3B step 5 | Home and Program redesign; Home suggestion respects muscle recovery | QA of gym-v82 found QA-4/QA-5; fixed in gym-v83 on `develop`, staging updated, waiting for QA | `checkpoint/phase3b-step5-start` = `76328bd`; `checkpoint/phase3b-step5a` = `786260d` (Home); `checkpoint/phase3b-step5b` = `37b8e3e` (Program) | Pending |
| 3B QA-4/QA-5 | Builder heading showed raw code; unrelated workout shown as planned-day completion | QA-4 approved; QA-5 refined in gym-v84 | `checkpoint/phase3b-qa45-start` = `74834d5`; `checkpoint/phase3b-qa45` = `0945701` | Pending |
| 3B QA-5 follow-up | Done only for a fully completed planned day; otherwise neutral "Workout logged" | Approved (step 5 approved for development) | `checkpoint/phase3b-qa5b-start` = `ba7621b`; `checkpoint/phase3b-qa5b` = `8986448` | Pending |
| 3B step 6 | Exercise library and recovery map | Approved for development (QA of gym-v86); search separator issue recorded for step 8 | `checkpoint/phase3b-step6-start` = `07cdab3`; `checkpoint/phase3b-step6a` = `28d94ce` (Exercises); `checkpoint/phase3b-step6b` = `c2c1c98` (Recovery map); `checkpoint/phase3b-step6` = `5dd3cad` | Approved 2026-12-24 |
| 3B step 7 | Stats, Profile, Coach | Conditionally approved for development (QA of gym-v87); QA items fixed in step 8 | `checkpoint/phase3b-step7-start` = `5dd3cad`; `checkpoint/phase3b-step7` = `ee996a7` | Conditional 2026-12-24 |
| 3B step 8 | QA fixes (records, coach sets, search), unused CSS, final polish and accessibility | Approved for development (QA of gym-v89); production release not approved | `checkpoint/phase3b-step8-start` = `926470b`; `checkpoint/phase3b-step8` = `793a060`; `checkpoint/phase3b-step8b` = `e707242` | Approved 2026-12-24 |
| 4A | Data integrity and backup safety: checked import, size limits, partial/full reconciliation, idempotent repeats, safe conflicts | Approved for development (QA of gym-v90) | `checkpoint/phase4a-start` = `e707242`; `checkpoint/phase4a` = `c0e572c` | Approved 2026-12-24 |
| 4B.1 | Firebase security and cloud sync integrity: proposed least-privilege rules tested on the emulator; workout-safe sync merge; retry of failed uploads | Emulator results acknowledged by QA; not closed because of F6. Production rules not provided yet | `checkpoint/phase4b1-start` = `c0e572c`; `checkpoint/phase4b1` = `e745c5b` | Open (F6) |
| 4B.1 follow-up | Shared-device account isolation (F6): one owner's data per workspace, others kept aside, explicit consent for data without an account | Accepted provisionally by QA for development | `checkpoint/phase4b1f-start` = `e745c5b`; `checkpoint/phase4b1f` = `e96eacf` | Provisional |
| 4B.1 final hardening | Storage-full fail-closed lock, switch journal and crash recovery, cross-tab write guard, photo isolation, uncertain legacy data, stale gym-v73 release and rollback plan | Complete on `develop` (gym-v93), staging updated (Firebase off there), approved by QA for development (Phase 4B.1 approved) | `checkpoint/phase4b1h-start` = `e96eacf`; `checkpoint/phase4b1h` = `24045fb` | Approved (development) |
| 4B.2 legacy checkpoint | Previously synced legacy data with uncertain ownership hidden and isolated; offered back only on cloud evidence plus confirmation; never deleted | Complete on `develop` (gym-v94), all suites pass (`docs/PHASE4B1_FIREBASE_SECURITY.md` section 11) | `checkpoint/phase4b2-start` = `24045fb` | Part of 4B.2 |
| 4B.2 security hardening | API key and domain audit; authentication (neutral reset answer, 8+ for new passwords); Content Security Policy; App Check evaluation; stale-client rollout; consolidated blockers | Approved by QA for development (gym-v96, `docs/PHASE4B2_SECURITY_HARDENING.md`) | `checkpoint/phase4b2-start` = `24045fb`; substeps `checkpoint/phase4b2-legacy`, `-apikey`, `-auth`, `-csp`, `-appcheck`, `checkpoint/phase4b2` | Pending |
| 4C real-device and integration testing | Firebase test environment (owner setup, harness); legacy recovery review; Web Locks fallback; physical-device checklist D1–D9 and beyond; simulations recorded separately | Complete on `develop` (gym-v98), waiting for QA. **Physical-device and real-Firebase tests NOT performed** (`docs/PHASE4C_REAL_DEVICE_TESTING.md`, `docs/PHASE4C_DEVICE_CHECKLIST.md`) | `checkpoint/phase4c-start` = `3280124`; `checkpoint/phase4c-legacy`, `-weblocks`, `-harness`, `checkpoint/phase4c` | Pending |
| 4B.2–10 | — | Not started | — | — |

## Completed tasks

- Setup: baseline checkpoint branch, `develop` branch, this file. No application code changed.
- Phase 1: audit of architecture, features, dependencies and storage (`docs/AUDIT_PHASE1.md`).
- Phase 1: verified backup: remote checkpoint branch = production commit; live files match by SHA-256; offline `git bundle` verified, restored and `fsck`-clean.
- Phase 1: baseline test suite added to the repo (`tests/baseline.js`, `tests/README.md`), 11/11 passing, each test confirmed to catch a deliberate fault.
- Phase 2 (`docs/AUDIT_PHASE2.md`, fixes in commit `6fbaad0`):
  - B1: failed saves are detected, with a warning, backup download and retry. Finishing a workout no longer reports success or loses the workout when it could not be saved.
  - B2: release check `tests/check-sw-version.js`. The install step bypasses the HTTP cache. Upgrade from gym-v73 verified mid-workout. VERSION is gym-v74 (develop only).
  - B3: offline fallback to the app page only for page navigations.
  - Rest: the exercise menu shows and changes the rest the countdown uses.
  - Recovery: new users see "no data" instead of 100%.
  - 10 new automated tests; 21/21 passing.
- Phase 2.1 (`docs/AUDIT_PHASE2.md` section 8, code commit `3e41347`):
  - The open workout can be exported while storage is full or blocked, with no backup-format change.
  - Restoring or finishing afterwards never duplicates or overwrites.
  - A leftover open copy is closed when history already saved it.
  - "Try again" is exact per failed key and completes an unsaved finish.
  - 7 new tests; 28/28 passing.
- Phase 3A (`docs/PHASE3A_DESIGN.md`, branch `phase3-design`):
  - Design proposal for 8 screens as mobile previews (he/en/ru, dark/light, fictional data) in a private design canvas.
  - Comparison with the current screens, design system with measured contrast, screen-by-screen proposal, Phase 3B plan.
  - Found: the app's fonts have no Cyrillic, so Russian uses the system font.
  - No application code, data, storage, Firebase or algorithm changed.
  - High-resolution export for review: 48 proposed and 48 current screens (he/en/ru × dark/light, 3×), 9 review sheets,
    3 boards. Corrected the claim that the app has no bottom tab bar on phones (it does).

## Test results

Phase 3B step 8, QA fixes and final polish (gym-v88): `tests/baseline.js` **46/46 PASS** (42 existing + `qaRecordRules`, `qaCoachSets`, `qaSearchResults`, `a11yScreens`; all four fail on gym-v87); dock 16/16; components 0 problems; layout 126 shots, 0 problems; CSS cleanup 252/252 images identical; vs gym-v87 only Stats changes. Details: `docs/AUDIT_PHASE3B.md` section 17; release blockers section 18.

Phase 3B step 7, Stats, Profile, Coach (gym-v87): `tests/baseline.js` **42/42 PASS** (39 existing + `statsScreen`, `profileScreen`, `coachSheet`; all three fail on `5dd3cad`); dock 16/16; components 0 problems; layout 126 shots, 0 problems; pixel comparison with `5dd3cad` changes only Stats and Profile. Details: `docs/AUDIT_PHASE3B.md` section 16.

Phase 3B step 6, Exercises and Recovery map (gym-v86): `tests/baseline.js` **39/39 PASS** (37 existing + `libraryScreen`, `recoveryMap`); dock 16/16; components 0 problems; layout 126 shots, 0 problems; pixel comparison with gym-v84 changes only Exercises and Home. Details: `docs/AUDIT_PHASE3B.md` section 15.

Phase 3B QA-5 follow-up (gym-v84): `tests/baseline.js` **37/37 PASS** (`programDayStatus` adds full completion, one set short, 3 of 22 sets); dock 16/16; components 0 problems; layout 126 shots, 0 problems. Details: `docs/AUDIT_PHASE3B.md` section 14.

Phase 3B QA-4/QA-5 (gym-v83): `tests/baseline.js` **37/37 PASS** (35 existing + `noRawCode`, `programDayStatus`); dock 16/16; components 0 problems; layout 126 shots, 0 problems. Details: `docs/AUDIT_PHASE3B.md` section 13.

Phase 3B step 5, Home and Program (gym-v82): `tests/baseline.js` **35/35 PASS** (32 existing + `homeRecoverySuggestion`, `homeLayout`, `programScreen`); dock 16/16; components 0 problems; layout 126 shots, 0 problems (new `plan` screen). Details: `docs/AUDIT_PHASE3B.md` section 12.

Phase 3B QA-2/QA-3 (gym-v80): `tests/baseline.js` **32/32 PASS** (30 existing + `qaEditSync`, `qaRestTimerClear`; both fail on gym-v79); dock 16/16; components and layout 0 problems; 216/216 screenshots identical to gym-v79. Details: `docs/AUDIT_PHASE3B.md` section 11.

Phase 3B step 4, active workout (gym-v79): `tests/baseline.js` **30/30 PASS** (29 existing + new `workoutCard`); dock 16/16; components 0 problems; layout 0 problems; 180/216 screenshots pixel-identical to gym-v78 (the 36 others are the workout screen). Details: `docs/AUDIT_PHASE3B.md` section 10.

Phase 3B QA correction 1 (gym-v78): `tests/baseline.js` **29/29 PASS** (28 existing + new `readinessConsistent`, which failed on `cb220d2`); layout 0 problems; dock 16/16; components 0 problems. Details: `docs/AUDIT_PHASE3B.md` section 9.

Phase 3B foundations, on `develop` (details: `docs/AUDIT_PHASE3B.md` section 4):

| Check | Result |
|---|---|
| `node tests/baseline.js` | **28/28 PASS** after each of steps 1, 2 and 3 |
| `node tests/check-sw-version.js` | OK after each step |
| `node tests/layout.js <dir> --strict-start` (6 screens × he/en/ru × dark/light × 360/390/1280) | Before: 48 of 108 shots with problems (start button below the fold on phones; 40 px desktop tabs). After step 3: **0 problems** |
| `node tests/components.js <dir>` | 18 pages, 0 problems |
| `node tests/dock.js` | 16/16 PASS |
| Pixel comparison of all screens, steps 1 and 2 | 215/216 identical; 1 anti-aliasing difference that also varies between runs |

Desktop Chromium with phone-sized windows only: not proof of real iPhone or Android behaviour.

Phase 3A, `node tests/baseline.js` on `phase3-design`: **28/28 PASS** at the start (`b4c846f`) and again after the
phase's documentation changes. No application file changed in Phase 3A.

Phase 2.1, `node tests/baseline.js` on `develop`: **28/28 PASS**. The 7 new tests (recoveryExportFull,
recoveryExportBlocked, recoveryImport, clearFails, noDuplicates, retryHonest, retryOtherData) all failed on the Phase 2
code `3cbd105`.

Phase 2, `node tests/baseline.js` on `develop` after the fixes: **21/21 PASS** (original 11 + new: swVersion,
storageFull, storageFullDuringWorkout, storageBlocked, restTimer, newUserRecovery, interrupted, offlineFallback,
swUpgrade, oldBackup). Before the fixes, the original 11 passed and 7 of the 10 new tests failed on the confirmed bugs.
Details: `docs/AUDIT_PHASE2.md` section 5.

Phase 1 baseline suite, `node tests/baseline.js`, run on `develop` (application code identical to `a8ef147`):

| Test | Result |
|---|---|
| boot (he/en/ru × light/dark × 360/390/1280) | PASS |
| dataPreserved | PASS |
| workout | PASS |
| nutrition | PASS |
| units | PASS |
| backup | PASS |
| bodyMap | PASS |
| demo3d | PASS |
| spotter | PASS |
| xss | PASS |
| staticChecks | PASS |

Earlier ad-hoc checks (before Phase 1, on production code `a8ef147`):
- Quick actions / settings / backup crawl (he, en, ru; 360–1440 px): pass
- Navigation, back button, Escape, achievements, random workout: pass
- Weekly summary (he, en, ru; light and dark): pass
- Profile, search, nutrition, post-workout meal, sync markers: pass
- Body map (recovery / week, tap, flip, he/en/ru): pass
- 3D demo arm audit (61 exercises): no elbow reversal or upper-arm spin; 5 exercises flagged only for arms behind the torso (squat, pull-up, chin-up, overhead press, incline press), reviewed visually as correct for the movement

## Current issues and limitations

- **Phase 4C:** no physical-device test and no real-Firebase test has been performed; the owner setup for an isolated Firebase test project is in `docs/PHASE4C_REAL_DEVICE_TESTING.md` section 2 and the manual checklist in `docs/PHASE4C_DEVICE_CHECKLIST.md`. Hidden legacy data has no in-app recovery (owner decision pending). B5 (3D arm positions) still needs a coach review. Video playback could not be checked from the development environment.

- **Phase 4B.2:** the consolidated list of production release blockers is `docs/PHASE4B2_SECURITY_HARDENING.md` section 6. Production Firebase settings (API key restrictions, authorized domains, enumeration protection, password policy, rules) were not inspected or changed; real sign-in and sync under the CSP need a test Firebase project. The CSP needs `style-src 'unsafe-inline'` and cannot set `frame-ancestors` on GitHub Pages. App Check is evaluated, not added.

From the Phase 1 audit (full list in `docs/AUDIT_PHASE1.md`):
- B1: fixed on develop in Phase 2 (not deployed). Not tested on real iOS/Android devices.
- S1 (Medium): Firestore security rules are not in the repo and cannot be reviewed or tested from here.
- B2: release check added in Phase 2. It must be run before a release; there is no CI.
- Phase 2 / 2.1 tests run in desktop Chromium only, with simulated storage failures. They do **not** prove real-device behaviour.
- Fixed in step 8 (gym-v88): the step 6 search separator issue and the "row" → "Chest press machine" match; the step 7 QA record and coach-sets differences. Open: searching "chin" still lists machines (fuzzy word match). All production release blockers: `docs/AUDIT_PHASE3B.md` section 18.
- **Mandatory before any production release:** real-device checks D1–D9 on iPhone (Safari and Home Screen app) and Android (Chrome and installed app), listed in `docs/AUDIT_PHASE2.md` section 9. Status: **not done**.
- The recovery backup holds logged sets only (not planned-but-undone sets); details in `docs/AUDIT_PHASE2.md` section 8.
- **Fixed on `develop` in Phase 4A (gym-v90), pending QA:** partial-versus-full workout backup reconciliation and the restore size limit (S4); see `docs/PHASE4A_DATA_INTEGRITY.md`. Open from 4A: import conflicts are kept as on this device and reported by count only; no import undo; cloud-sync merge not changed or tested.
- Phase 3A decisions taken in Phase 3B: recovery colours are green / amber / red with neutral grey for no data, always with a word. A Cyrillic font is **not needed**: body text uses system fonts that include Cyrillic on Apple, Windows and Android (reasoning in `docs/AUDIT_PHASE3B.md` section 3).
- Phase 3B: the new tab bar and action dock still need real-device checks (safe areas, dynamic viewport height, dock above the iPhone home indicator). The `.hx-*` components are not yet used by any screen.
- Staging: https://hyperionx-staging.github.io/ (repository `hyperionx-staging/hyperionx-staging.github.io`), a separate origin from production, with cloud sync off. Identified by its on-screen label and `/version.json`.
- Home readiness: the big number is still the 14-muscle average, so it can stay high next to "Partial recovery" after a one-muscle workout. Changing the number would change the recovery algorithm (not requested).
- **Addressed in step 5 (gym-v81):** Home's "repeat last workout" suggestion now respects muscle recovery; program days and weekly plans are kept, and repeating stays one tap away. See `docs/AUDIT_PHASE3B.md` section 12.
- Active workout: the current set appears in the card and in its exercise table (kept in sync on purpose).
- Service worker: the Google Fonts cache is deleted on every version update, so fonts download again (minor, pre-existing).
- T3: Git history is about 270 MB, mostly old test screenshots.
- T4: README out of date; asset credits inconsistent between README and source files.


- Camera Spotter is beta. It was tested only with recorded video fed as a fake camera, not on a real phone camera.
- 3D exercise demos are procedural poses on one rigged model; there is no motion-captured animation library.
- `docs/HYPERIONX-guide.xlsx`: internal links do not always work in the iPhone quick preview (they do in Excel and Google Sheets).
- No automated unit tests; checks are browser-level scripts.

## Version history

| Version | Date | Summary |
|---|---|---|
| gym-v98 | 2026-12-25 | Without Web Locks, simultaneous account switches in two tabs now complete (one tab finishes, the other reloads) (`develop` only) |
| gym-v97 | 2026-12-25 | Hidden legacy data is no longer offered on email + content-hash evidence; it stays isolated (`develop` only) |
| gym-v96 | 2026-12-24 | Content Security Policy (meta tag); inline form handler replaced; MediaPipe usage log now blocked (`develop` only) |
| gym-v95 | 2026-12-24 | Password reset gives the same answer whether or not an account exists; new passwords 8+ characters (`develop` only) |
| gym-v94 | 2026-12-24 | Legacy data synced before with an account (owner uncertain) is hidden at the update and offered back only to an account whose cloud proves this device synced with it, with confirmation (`develop` only) |
| gym-v93 | 2026-12-24 | Account isolation hardening: data locked in place when it cannot be put aside, switch journal with crash recovery, writes refused in a tab whose owner changed, photo images kept while another kept owner names them, warning for data synced before with another account (`develop` and staging only) |
| gym-v92 | 2026-12-24 | Shared-device account isolation: signing out puts the account's data aside (kept, hidden), another account never receives it, data without an account is linked only by explicit choice (`develop` and staging only) |
| gym-v91 | 2026-12-24 | Cloud sync never replaces a workout with a less complete copy (sign-in, stale copies, offline finish), keeps differing copies, and retries failed uploads (15 s to 5 min); proposed Firestore and Storage rules added (not deployed) (`develop` and staging only) |
| gym-v90 | 2026-12-24 | Backup restore checks the whole file first (size, format, every workout) and changes nothing if it fails; a fuller copy of a workout completes a partial one; repeats and conflicts never duplicate or overwrite with older data (`develop` and staging only) |
| gym-v89 | 2026-12-24 | One accent: remaining purple coach surfaces (Home card, Program builder card, program interview, post-workout note) use the neutral surfaces (`develop` and staging only) |
| gym-v88 | 2026-12-24 | Stats records follow the weekly summary; coach weekly sets match Stats for new users; search labels and "pull" match fixed; 5.4 KB unused CSS removed; larger search tap targets (`develop` and staging only) |
| gym-v87 | 2026-12-24 | Stats period switch, estimated-max trend, totals and records; Profile tiles, settings list, sync and backup status; Coach today's call with facts, neutral styling (`develop` and staging only) |
| gym-v86 | 2026-12-24 | Recovery map: state colours with words, counts, estimate note, muscle selection from the figure or a keyboard-accessible list (`develop` and staging only) |
| gym-v85 | 2026-12-24 | Exercise library: one search field, group chip row, filters sheet, readable rows, exercise details (`develop` and staging only) |
| gym-v84 | 2026-12-24 | A planned day shows done only when every planned exercise has all its planned sets completed; otherwise neutral "Workout logged" (`develop` and staging only) |
| gym-v83 | 2026-12-24 | QA-4: builder heading shows "Your program" again (duplicate text key); QA-5: a planned day is done only when the workout matches it, otherwise "Workout logged today"; coach heading follows (`develop` and staging only) |
| gym-v82 | 2026-12-24 | Program redesign: week card with the lighter week, 7-day strip, A/B view, day cards with Start on today (`develop` and staging only) |
| gym-v81 | 2026-12-24 | Home redesign; with no program or weekly plan, Home no longer suggests repeating a session whose muscles are still recovering (`develop` and staging only) |
| gym-v80 | 2026-12-24 | QA fixes on `develop` and staging only: editing a done set updates its chip, header volume and PR badge at once; rest timer no longer covers the workout controls on short phones |
| gym-v79 | 2026-12-23 | Active workout redesign on `develop` and staging only: current-set card, large steppers, Done set in the dock; Russian rest-timer overlap fixed |
| gym-v78 | 2026-12-23 | QA correction on `develop` and staging only: Home readiness says "full recovery" only when every muscle is ready |
| gym-v77 | 2026-12-23 | Phase 3B step 3 on `develop` only: restyled bottom tab bar, 44 px desktop tabs, Home action dock |
| gym-v76 | 2026-12-23 | Phase 3B step 2 on `develop` only: `.hx-*` base components (unused by screens yet) |
| gym-v75 | 2026-12-23 | Phase 3B step 1 on `develop` only: `--hx-*` design tokens (no visual change) |
| gym-v74 | 2026-12-23 | Phase 2 on `develop` only, not deployed: save-failure warning, safe finish, rest menu, new-user readiness, offline fallback |
| gym-v73 | 2026-12-23 | Body map: large figure, front/back flip, tap a muscle (production baseline) |
| gym-v72 | 2026-12-23 | One post-workout meal card per day |
| gym-v71 | 2026-12-23 | 3D demo arm fixes |
| gym-v70 | 2026-12-23 | Body-weight button |

## Rollback instructions

Phase 4C (on `develop`): `git reset --hard checkpoint/phase4c-start` (gym-v96) or a substep checkpoint (`checkpoint/phase4c-legacy`, `-weblocks`, `-harness`). gym-v97/v98 keep every storage format of gym-v94–v96.

Phase 4B.2 (on `develop`): `git reset --hard checkpoint/phase4b2-start` (gym-v93), or a substep checkpoint (`checkpoint/phase4b2-legacy`, `-apikey`, `-auth`, `-csp`, `-appcheck`); removing only the CSP: delete the `Content-Security-Policy` meta line in `index.html` and bump `sw.js`. Device-side limits: `docs/PHASE4B2_SECURITY_HARDENING.md` section 5.4.

Production (`main`) back to the baseline, keeping history:
```
git checkout main
git revert --no-edit checkpoint/v73-baseline..HEAD   # one revert commit per change since the baseline
git push origin main                                # GitHub Pages redeploys in ~1–2 minutes
```
Then bump `VERSION` in `sw.js` so installed apps drop the cached files.

Discard Phase 3B steps (on `develop`; use the checkpoint before the step to undo):
```
git checkout develop
git reset --hard checkpoint/phase3b-step2   # undo step 3; -step1 undoes step 2; checkpoint/phase3b-start undoes all of Phase 3B
git push --force-with-lease origin develop
```

Discard Phase 3A (documentation only):
```
git checkout phase3-design
git reset --hard checkpoint/phase3a-start
git push --force-with-lease origin phase3-design
```

Discard only Phase 2.1:
```
git checkout develop
git reset --hard checkpoint/phase2.1-start
git push --force-with-lease origin develop
```

Discard unapproved Phase 2 work (back to the approved Phase 1 state):
```
git checkout develop
git reset --hard checkpoint/phase2-start
git push --force-with-lease origin develop
```

Discard all development work back to production:
```
git checkout develop
git reset --hard checkpoint/v73-baseline   # or the phase checkpoint branch
git push --force-with-lease origin develop
```
User data is not touched by a code rollback (it lives in the browser and Firebase).

## Modified files log

| Phase | File | Change |
|---|---|---|
| Setup | DEVELOPMENT_PROGRESS.md | Created |
| 1 | DEVELOPMENT_PROGRESS.md | Phase 1 status, tests, issues |
| 1 | docs/AUDIT_PHASE1.md | Created (audit report) |
| 1 | tests/baseline.js | Created (baseline suite) |
| 1 | tests/README.md | Created |
| 1 | Application files | None changed |
| 2 | js/app.js | Save-failure tracking and warning, safe finish, rest menu, no-data readiness |
| 2 | js/i18n.js, js/i18n-ru.js | 13 new text keys per language |
| 2 | css/app.css | Warning bar style |
| 2 | sw.js | gym-v74, install bypasses HTTP cache, navigation-only fallback |
| 2 | tests/baseline.js | 10 new tests |
| 2 | tests/check-sw-version.js | Created (release check) |
| 2 | tests/README.md, docs/AUDIT_PHASE2.md | Documentation |
| 2.1 | js/app.js | Per-key failed-write tracking, exact retry, recovery export of the open workout, leftover cleanup |
| 2.1 | tests/baseline.js | 7 new tests, per-key failure simulator |
| 2.1 | docs/AUDIT_PHASE2.md, DEVELOPMENT_PROGRESS.md, tests/README.md | Results, limitations, real-device checklist |
| 3A | docs/PHASE3A_DESIGN.md | Created (design system, screen proposals, 3B plan, blockers) |
| 3A | DEVELOPMENT_PROGRESS.md | Phase 2/2.1 approval status, Phase 3A row, tests, issues, rollback |
| 3A | Application files | None changed |
| 3A | docs/PHASE3A_DESIGN.md, DEVELOPMENT_PROGRESS.md | Export section; tab-bar correction; decisions updated |
| 3B | css/app.css | Steps 1–3: `--hx-*` tokens, `.hx-*` components, tab bar and dock styles (appended; no existing rule edited) |
| 3B | index.html | `#dock` element after `<main>` |
| 3B | js/app.js | `dockSync()` / `dockH()` and one call in `render()` |
| 3B | sw.js | gym-v75, gym-v76, gym-v77 |
| 3B | tests/baseline.js | `swUpgrade` reads the version from `sw.js` |
| 3B | tests/layout.js, tests/components.html, tests/components.js, tests/dock.js | Created (layout matrix, component gallery and check, dock check) |
| 3B | docs/AUDIT_PHASE3B.md, DEVELOPMENT_PROGRESS.md, tests/README.md | Documentation |
| 3B QA1 | js/app.js | Readiness status: "full recovery" only when every muscle is ready (one condition in `dash()`) |
| 3B QA1 | sw.js | gym-v78 |
| 3B QA1 | tests/baseline.js | New test `readinessConsistent` (he/en/ru × 3 scenarios) |
| 3B QA1 | docs/AUDIT_PHASE3B.md, DEVELOPMENT_PROGRESS.md, tests/README.md | Documentation |
| 3B step 4 | js/app.js | Current-set card (`cwCard`), `cwStep`/`cwDone`/`cwEdit`/`cwGo` actions, workout dock states, card/table field sync |
| 3B step 4 | js/i18n.js, js/i18n-ru.js | 5 new keys per language (`wcDone`, `wcProg`, `wcNext`, `wcAll`, `wcW`) |
| 3B step 4 | css/app.css | Active workout styles; Russian rest-timer overlap fix |
| 3B step 4 | sw.js | gym-v79 |
| 3B step 4 | tests/baseline.js, tests/dock.js | New `workoutCard` test; dock test updated for the workout dock |
| 3B step 4 | docs/AUDIT_PHASE3B.md, DEVELOPMENT_PROGRESS.md, tests/README.md | Documentation |
| 3B QA-2/3 | js/app.js | `wkLive()` (live chip/volume/PR update while typing), `cwReveal()` (controls clear of the rest timer), header value ids, superset hand-off scroll |
| 3B QA-2/3 | css/app.css, sw.js | Lower rest timer bar on short phones; gym-v80 |
| 3B QA-2/3 | tests/baseline.js, tests/README.md | `qaEditSync`, `qaRestTimerClear` |
| 3B QA-2/3 | docs/AUDIT_PHASE3B.md, DEVELOPMENT_PROGRESS.md | Documentation |
| 3B step 5 | js/app.js | Home: `dash()`, `viewStart()`, `gsLine()`, `sessScore()`, recovery-aware `sessInfo()`; Program: `viewPlan()`, `pgVw`; actions `hxMap`, `pgVw`, `pgJump` |
| 3B step 5 | js/i18n.js, js/i18n-ru.js | New `hx*` and `pg*` keys for Home and Program |
| 3B step 5 | css/app.css, sw.js | Home and Program styles; gym-v81, gym-v82 |
| 3B step 5 | tests/baseline.js, tests/layout.js, tests/README.md | `homeRecoverySuggestion`, `homeLayout`, `programScreen`; `plan` layout screen |
| 3B step 5 | docs/AUDIT_PHASE3B.md, DEVELOPMENT_PROGRESS.md | Documentation |
| 3B QA-4/QA-5 | js/app.js | Builder note key; `dayState()` matches workouts to planned days |
| 3B QA-4/QA-5 | js/i18n.js, js/i18n-ru.js | `pgPrevNote`, `pgLogged`, `pgLoggedT`, coach heading; duplicate keys removed |
| 3B QA-4/QA-5 | css/app.css, sw.js | Logged marker and label; gym-v83 |
| 3B QA-4/QA-5 | tests/baseline.js, tests/README.md | `noRawCode`, `programDayStatus` |
| 3B QA-5 follow-up | js/app.js, js/i18n.js, js/i18n-ru.js, sw.js, tests/baseline.js | Strict completion rule; neutral label; gym-v84; new test cases |
| 3B step 6 | js/app.js | Exercises: `viewLib()`, `openLibFilt()`, `openExInfo()`; Recovery map: `mapCard()` recovery branch, `musShow()`, `recSt()`/`recWord()`/`recCol()` by state |
| 3B step 6 | js/i18n.js, js/i18n-ru.js | `lb*`, `eqN`, `xd*`, `rm*` keys; `recP` says estimate, not medical |
| 3B step 6 | css/app.css, sw.js | Exercises and Recovery map styles; gym-v85, gym-v86 |
| 3B step 6 | tests/baseline.js, tests/README.md | `libraryScreen`, `recoveryMap` |
| 3B step 7 | js/app.js | Stats progress block (`prsWin`, `stProgress`), Profile tiles and settings list (`meTiles`, `meSet`), coach facts (`coWhy`), sheet-only reopen in `setUnit`/`setTheme`/`setLang` |
| 3B step 7 | js/i18n.js, js/i18n-ru.js | 29 new keys per language |
| 3B step 7 | css/app.css | Stats, Profile and Coach sheet blocks appended |
| 3B step 7 | sw.js | gym-v87 |
| 3B step 7 | tests/baseline.js | `statsScreen`, `profileScreen`, `coachSheet` |
| 3B step 7 | docs/AUDIT_PHASE3B.md, DEVELOPMENT_PROGRESS.md, tests/README.md | Section 16; step 6 search separator issue recorded for step 8 |
| 3B step 8 | js/app.js | `prsWin` from `weekRep`; record note; `coSets` average over covered history; search label filter; whole-word "pull"/"hang" rules |
| 3B step 8 | js/i18n.js, js/i18n-ru.js | `stRecP`; coach set insights name the period |
| 3B step 8 | css/app.css | 79 unused selectors / 66 rules removed (T5); search tap area; record note |
| 3B step 8 | sw.js | gym-v88, gym-v89 |
| 3B step 8 | css/app.css | gym-v89: purple coach surfaces moved to the neutral surfaces and one accent |
| 3B step 8 | tests/baseline.js | `qaRecordRules`, `qaCoachSets`, `qaSearchResults`, `a11yScreens` |
| 3B step 8 | docs/AUDIT_PHASE3B.md, DEVELOPMENT_PROGRESS.md, tests/README.md | Sections 17 and 18 |
| 4A | js/app.js | `bkCheck`, `bkPlan`, `bkCovers`, `bkImport`; `importB` uses them; 10 MB limit for pasted text and files; older program not restored over a newer one |
| 4A | js/i18n.js, js/i18n-ru.js | `bkBig`, `bkNewer`, `bkDmg`, `bkRes` |
| 4A | sw.js | gym-v90 |
| 4A | tests/baseline.js, tests/README.md | `bkPartialFull`, `bkRepeatImport`, `bkInvalidFiles`, `bkConflicts`, `bkOversize`, `bkSafeRestore` |
| 4A | docs/PHASE4A_DATA_INTEGRITY.md, docs/AUDIT_PHASE3B.md, DEVELOPMENT_PROGRESS.md | Phase 4A audit and report; blockers 3 and 7 marked fixed on `develop` |
| 4B.1 | js/app.js | `syWk`; workout merge in `syPull`; `syRun` uploads workouts after the download, keeps failed uploads pending, retries with backoff |
| 4B.1 | firestore.rules, storage.rules | New, proposed, not deployed |
| 4B.1 | sw.js | gym-v91 |
| 4B.1 | tests/fs-emu.js, tests/firestore-rules.js, tests/sync.js, tests/README.md | Emulator harness, 45 rule checks, 9 sync tests |
| 4B.1 | docs/PHASE4B1_FIREBASE_SECURITY.md, docs/AUDIT_PHASE3B.md, DEVELOPMENT_PROGRESS.md | Audit, findings F1–F10, blockers 4, 10, 12 |
| 4B.1 follow-up | js/app.js | Account isolation module (`acctMove`, start-up check, `storage` reload), `acctSignIn`, `acctAsk`, `acctChoice`, `acctAddKept`, `acctAway`; write block while switching; sync guards; sign-out confirmation; kept-accounts note |
| 4B.1 follow-up | js/i18n.js, js/i18n-ru.js | `syOutP` updated; `syOutPend`, `syOutCur`, `ac*` keys |
| 4B.1 follow-up | css/app.css, sw.js | Choice sheet buttons; gym-v92 |
| 4B.1 follow-up | tests/sync.js, tests/README.md | 10 account-isolation tests; sign-in helper makes the explicit choice; `signOutStatus` follows the new sign-out behaviour |
| 4B.1 follow-up | docs/PHASE4B1_FIREBASE_SECURITY.md, docs/AUDIT_PHASE3B.md, DEVELOPMENT_PROGRESS.md | Section 9; blocker 12 |
| 4B.1 hardening | js/app.js | `acctMove`/`acctFinish`/`acctResume` with the `gym.acct.txn` journal; `acctSwitch` (Web Locks, 350 ms notice); `acctStale` write guard in `ls.set`, `sySave`, `syPull`; `acctLocked` (`ls.get` reads account keys as empty, `viewLocked`), `acctLockHere`, `acctLockedAuth`; `acctLegacy` and the warning sheet; `acctPhotoRefs` in photo delete |
| 4B.1 hardening | js/i18n.js, js/i18n-ru.js, css/app.css, sw.js | `acLock*`, `acBusy*`, `acStuck*`, `acPOther`, `acLocked`; locked card; gym-v93 |
| 4B.1 hardening | tests/sync.js, tests/stale-client.js (new), tests/README.md | 7 new emulator tests, `acctStorageFull` rewritten for fail-closed; stale-client measurement (10 checks) |
| 4B.1 hardening | docs/PHASE4B1_FIREBASE_SECURITY.md, docs/AUDIT_PHASE3B.md, DEVELOPMENT_PROGRESS.md | Section 10; blocker 12 |
| 4B.2 legacy | js/app.js, js/i18n.js, js/i18n-ru.js, sw.js | `acctIsLegacy` start-up hiding into `gym.acct.~<id>`, `acctLegacyCheck` (cloud evidence), `acctLegAsk`/`acctLegAdd`, legacy lock, Settings notes; `acLeg*` strings; gym-v94 |
| 4B.2 legacy | tests/sync.js, tests/README.md, docs/PHASE4B1_FIREBASE_SECURITY.md | `acctLegacy` rewritten; section 11 |
| 4B.2 auth | js/app.js, js/i18n.js, js/i18n-ru.js, sw.js, tests/sync.js | Neutral password-reset answer, 8+ characters for new accounts, policy error mapped; `syWeak`/`syResetSent` texts; `authMessages` test; gym-v95 |
| 4B.2 CSP | index.html, js/app.js, sw.js, tests/csp.js (new), tests/README.md | Policy meta tag; `onsubmit` replaced by a listener; 18-check CSP test; gym-v96 |
| 4B.2 docs | docs/PHASE4B2_SECURITY_HARDENING.md (new), DEVELOPMENT_PROGRESS.md | Sections 1–6: API keys, authentication, CSP, App Check, rollout, blockers |
| 4C legacy | js/app.js, js/i18n.js, js/i18n-ru.js, sw.js, tests/sync.js, tests/README.md, docs/PHASE4B1_FIREBASE_SECURITY.md | Legacy offer removed (`acctLegacyCheck`, `acctLegAsk`, `acctLegAdd`, `acLeg*` strings except `acLegHid`/`acLegOut`); `acLegOut` rewritten; `legacyNotProof`; `acctLegacy` updated; section 11.3 superseded note; gym-v97 |
| 4C Web Locks | js/app.js, sw.js, tests/sync.js, tests/README.md | `acctMine` in `acctSwitch` and the storage listener; `SYNOLOCKS` mode; `acctTabsSwitchRace`; test notes in the runner; gym-v98 |
| 4C harness | tests/real-firebase.js (new), tools/build-staging.sh (new), tests/README.md | Real-Firebase checks (test project only), staging build with a guarded test-project option |
| 4C docs | docs/PHASE4C_REAL_DEVICE_TESTING.md (new), docs/PHASE4C_DEVICE_CHECKLIST.md (new), docs/PHASE4B2_SECURITY_HARDENING.md, tests/timer-suspend.js (new), tests/README.md, DEVELOPMENT_PROGRESS.md | Owner setup, findings, results; manual checklist; blockers updated; locked-screen timer simulation |
| 4C r2 | docs/PHASE4C_DEVICE_CHECKLIST.md (revision 2), docs/PHASE4C_DEVICE_RESULTS.md (new), docs/PHASE4C_REAL_DEVICE_TESTING.md, tools/staging/hx-test-fill.html (new), tools/build-staging.sh | QA review: saved/unsaved data and verified backup in storage tests, version label and clean state for upgrades, IDs and expected results for every test, results log; staging-only storage test tool linked from the staging label. No app change |
| Rebrand step 1 | icons/mark.png, icons/icon-192.png, icons/icon-512.png, icons/icon-maskable-512.png, icons/apple-touch-icon.png | ZEUSREP lightning symbol cut from the owner's official logo; same file names and sizes |
| Rebrand step 1 | index.html, manifest.webmanifest, js/pwa.js, js/i18n.js, js/i18n-ru.js, js/app.js | Visible name HYPERIONX → ZEUSREP (title, Home Screen name, header, side menu, share cards, share and photo file names, media album, reminders); slogan "EVERY REP. THUNDER." replaces "WORKOUT & PERFORMANCE" |
| Rebrand step 1 | sw.js | gym-v99 |
| Rebrand step 1 | docs/REBRAND_ZEUSREP_STEP1.md (new), DEVELOPMENT_PROGRESS.md | Report; unchanged identifiers listed |
