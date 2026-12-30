# Daily workflow map: current app to 2.0

Companion to the [decision record](README.md). "Current" was read from the source at `3d5eaef`; tap counts were traced through the code, not timed on a device. "2.0" is proposed, and nothing here is implemented.

## Route migration

| Current | Who can open it now | 2.0 | How to move |
|---|---|---|---|
| `/home` | Paired device | `/today` | Permanent redirect. Installed PWAs keep `/home` as their start URL, so the redirect must stay. |
| `/track` | Paired device | `/today` | Redirect. The timeline moves into Today (#25). |
| `/add` | Paired device | `/log` | Redirect. |
| `/weekly` | Paired device | `/week` | Redirect. |
| `/foods` | Signed-in web | `/library/foods` | Redirect. |
| `/meals` | Signed-in web | `/library/meals` | Redirect. |
| `/reports` (`?section=overview`) | Signed-in web | `/week` | Redirect. Longer ranges stay reachable from Week until Insights (#36) replaces them. |
| `/reports?section=nutrients` | Signed-in web | `/week?view=nutrients` | Redirect that rewrites the query. |
| `/devices` | Signed-in web | `/settings/devices` | Redirect. |
| `/settings?section=…` | Signed-in web | `/settings?section=…` | Unchanged. `daily-goals`, `preferences` and `data` keep working. |
| `/link` (`?pwa=true`) | Anyone | `/link` | Unchanged. After pairing, go to `/today`. |
| `/login` | Anyone | `/login` | Unchanged. After sign-in, go to `/today`. |
| `/signup` | Anyone | `/signup` | Unchanged. After sign-up, go to `/today`. |
| `/landing` | Anyone | `/landing` | Unchanged public page. |

Do not remove a redirect before #45 records the release decision. `/api/*` routes are outside this map.

**The hard part is access, not paths.** Today the phone pages check for a device token and the web pages check for a Supabase session. Each 2.0 screen must accept either, without sending a signed-in desktop to `/link` or dropping a paired phone (#10, #24). Settings actions that need a full session (devices, data deletion) must stay session-only.

## Entry points

| Entry | Current destination | 2.0 destination |
|---|---|---|
| `/`, phone with device token cookie | `/home` | `/today` |
| `/`, phone without it | `/link` | `/link` |
| `/`, desktop signed in | `/settings` | `/today` |
| `/`, desktop signed out | `/landing` | `/landing` |
| Installed PWA (`start_url`) | `/home` | `/today` |
| Pairing success, or `/link` with a valid token | `/home` | `/today` |
| Phone page without a token | `/link` | `/link` |
| Web page without a session | `/landing` | `/landing` |
| Login and signup success | `/reports` | `/today` |
| Auth callback | `/settings` | `/today` |
| Sign out | `/landing` | `/landing` |
| "Not found" → Go Home | `/` | `/` |
| Phone bottom bar | Home, Track, Add, Weekly | Today, Log, Week, Library, Settings |
| Desktop sidebar | Foods, Meals, Reports, Devices, Settings | Today, Log, Week, Library, Settings |
| Home and Weekly empty-state buttons | `/add` | `/log` |
| Tap a day in Weekly | `/track` on that date | `/today` on that date |
| After adding food | `/track` | `/today` |
| Today: Search / Scan buttons | none | `/log` with search focused / scanner open |

## Keyboard paths

**Current.** There are no shortcuts. Phone pages need a device token, so a signed-in desktop cannot log food at all. On those pages, food rows answer Enter and Space and the amount field commits on Enter. Track's edit, move and delete buttons sit behind a swipe: they can receive focus while hidden.

**2.0 proposal.** Every action is reachable with Tab, Enter and Space, with visible focus. Shortcuts add speed:

| Key | Action | In mockup |
|---|---|---|
| `t` | Today | yes |
| `l` or `/` | Log, focus search | yes |
| `w` | Week | yes |
| `y` | Library | yes |
| `,` | Settings | yes |
| `1`–`3` | Log usual 1–3 | yes |
| `z` | Undo the last change | yes |
| `Esc` | Close and return to Today | yes |
| `↑` `↓`, Enter | Move through results, open preview | no |

Requirements for #24 and #26:

- Ignore shortcuts while focus is in a field or a modifier is held.
- Settings must be able to turn single-key shortcuts off (WCAG 2.1.4).
- The Undo message must not steal focus, and must stay while focused or hovered. Five seconds, as now, is too short for keyboard use.

| Task | 2.0 keys, starting on Today |
|---|---|
| Repeat a usual | `1` |
| Scan or type a barcode | `l`, Tab to Scan, Enter |
| Custom food | `l`, Tab to Custom food, Enter, type each field with Tab between, Enter |
| Undo | `z` |

## Tap counts

One tap is one press on a control. Typing and camera aiming are not counted. Start: the app is open on the day summary (`/home` now, Today in 2.0). Both default to one serving.

| Task | Current | 2.0 | Saved |
|---|---:|---:|---:|
| Repeat a pinned usual or saved meal | 4 | **1** | 3 |
| Repeat a recent food that is not pinned | 3 | **2** | 1 |
| Barcode scan and add | 3 | **2** | 1 |
| Custom food with calories and macros | 8 | **7** | 1 |
| Undo, right after adding | 1 | **1** | 0 |
| Delete an older entry, then undo | 4 and a swipe | **3** | 1 and the swipe |

| Task | Current path | 2.0 path |
|---|---|---|
| Saved meal | Add → Saved → meal → Add *n* servings | Usual |
| Recent food | Add (opens on Recent) → food → Add | Log → `+` |
| Scan | Add → Scan → *scan* → Add to Log | Scan → *scan* → Add to Today |
| Custom | Add → Manual → Name, Calories, Protein, Carbs, Fat → Create & Log | Log → Custom food (Name focused) → Calories, Protein, Carbs, Fat → Create and log |
| Undo after add | Undo | Undo |
| Delete and undo | Track → swipe → trash → Delete → Undo | Entry → Delete entry → Undo |

Notes:

- The current app also has a long-press quick add on food rows. It is not labelled and relies on the `contextmenu` event, which iOS Safari may not send (not tested), so it is not counted.
- Current Undo after deleting a **saved meal** does not restore it, and restored foods get a new log time (#7).
- "Repeat a pinned usual" assumes it is already pinned. Pinning is designed in #27.
- Custom food improves very little. Logging an estimate without creating a library food is #28.

## Data notes for later stories

- `daily_log.meal_type` is `NOT NULL`, defaults to `snack` and is constrained to four values. Optional tags need an additive migration and a compatibility plan (#14, #25). Existing values stay and show as subtle optional tags on the Today timeline (owner decision). This story changes no schema.
- Week must use local calendar dates (#5) before it can label a day "Not logged" reliably.
- Usuals need stored pins that can point to a food or a saved meal, with a serving (#27). Current favourites cover foods only.

Recovery: this story adds files under `docs/design/` only, so reverting its commit is enough.
