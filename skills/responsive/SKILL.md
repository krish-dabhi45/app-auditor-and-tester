---
name: responsive
description: The responsive and adaptive UI rules (R0–R13) app-auditor-and-tester audits, tests and fixes in an existing Flutter app — every screen, text, button and panel fitting every phone size, text size, orientation and tablet the app declares, with LayoutBuilder, MediaQuery.sizeOf, Flexible, Expanded, AspectRatio and SafeArea, without changing how the app looks where it already works. Use when auditing, testing or fixing layout in an app-auditor-and-tester run (.pipeline/TREE.md present).
---

# Responsive and adaptive UI — rules for an existing Flutter app

Every rule is a requirement and has a number; a finding cites it (`R4`). `P` is the pipeline command your prompt gives you.

## R0. Proof before a finding, and the size matrix

A layout defect is filed only with proof: a size-matrix widget test that fails (preferred — no device, seconds), a device run that shows it (screenshot), or a Flutter error in the device log (`A RenderFlex overflowed by`, `EXCEPTION CAUGHT BY`). A line `P layout-lint` lists is a *suspect* until one of these proves it.

The size matrix (`test/app_auditor_and_tester/fits_screen.dart`, copied from the plugin, never edited):
- **Always:** `phoneCases` — 320×568, iPhone SE 375×667, iPhone 17 Pro 402×874, Android 411×914, iPhone 17 Pro Max 440×956, with each one's system insets.
- **Landscape** (`landscapeCases`) only when the app declares it: `ios/Runner/Info.plist` `UISupportedInterfaceOrientations` has a landscape value, `android/app/src/main/AndroidManifest.xml` does not fix `android:screenOrientation` to portrait, and no `SystemChrome.setPreferredOrientations` locks portrait.
- **Tablets** (`tabletCases`: 744, 800 and 1376 wide) only when the app declares them: `TARGETED_DEVICE_FAMILY` in `ios/Runner.xcodeproj/project.pbxproj` contains `2`, or the Android manifest has no phone-only restriction (`<compatible-screens>`, `android:requiresSmallestWidthDp`) and the app has a layout for width ≥ 600. An app with neither keeps phones only — that is the app's decision, not a defect (R11).
- **Text sizes:** ×1 with `fullText` (nothing cut off), ×2 and ×3 with `fullText: false` (no overflow, everything reachable). ×2 is Android 14's largest font size ("the system supports font scaling up to 200%" — developer.android.com/about/versions/14/features). ×3 is a stress margin for iOS's accessibility sizes; the real largest iOS size is checked on the iPhone SE simulator with `xcrun simctl ui <udid> content_size accessibility-extra-extra-extra-large`.
- **Keyboard:** a screen with a text field, on the iPhone SE, with `keyboard: 260` — then only the text fields are checked, against the keyboard (R9).

`expectFitsScreen` (the template sets the system bars as a device reports them: `viewPadding`, and `padding` less the keyboard) fails on: an overflow or layout error; a tap target (found by widget type) outside the screen or under a system bar after it is scrolled to the middle of its scroll view; with the keyboard open, a text field under the keyboard; two tap targets that one `Row`, `Column`, `Stack` or `Wrap` lays out side by side and that partly overlap; text cut off (at ×1). A FAB or a bar floating over scrolling content is not an overlap. It was checked against 9 common correct layouts (bottom bars, FABs, pinned and unpinned `SliverAppBar`s, fields with suffix icons, long lists) that must pass, and against the defects that must fail (`templates/flutter/test/template_check_test.dart`). It returns the tap targets smaller than 48×48 (Android) / 44×44 (iOS) — the minimums flutter_test's `androidTapTargetGuideline` and `iOSTapTargetGuideline` enforce (api.flutter.dev) — for R8.

## The rules

- **R1. Layout follows the space available, not the device type or orientation.** Choose a layout with `LayoutBuilder` (the space this widget gets) or `MediaQuery.sizeOf(context)` (the window), at the Material window size class breakpoints: compact < 600, medium 600–839, expanded ≥ 840 dp wide; compact height < 480 (developer.android.com, "Window size classes"). Flutter: "Avoid writing code that checks whether the device you're running on is a 'phone' or a 'tablet'… use MediaQuery to get the size of the window" and avoid `OrientationBuilder`/orientation checks near the top of the tree (docs.flutter.dev/ui/adaptive-responsive/best-practices). `Platform.isIOS` for a platform-style widget is fine; for a layout size it is not.
- **R2. System bars and cut-outs.** No content under the status bar, notch or Dynamic Island, home indicator, or Android's navigation bar. Every screen body is in `SafeArea` (`SafeArea(top: false)` under an `AppBar`); a button pinned to the bottom goes in `bottomNavigationBar` wrapped in `SafeArea`; the last row of a list stays reachable above the home indicator. Insets come from `SafeArea` / `MediaQuery.paddingOf` at run time — never a hard-coded status-bar height. Android 15+ draws apps that target API 35 edge to edge, so this applies to Android too.
- **R3. Nothing has a size that cannot fit the smallest phone.** No width over 320 pt or height over 568 pt as a literal; no row of fixed widths that only adds up on one phone; no `Stack` + `Positioned` used to lay out a screen (only for what floats: a badge, a FAB, an overlay — placed from its nearest edge). Fixed sizes are right for what has its own size — an icon (24), an avatar, padding (16), a divider.
- **R4. Rows and columns give way.** In a `Row` or `Column`, the child that must shrink (text first, then fields) is `Expanded` or `Flexible`; `TextField` in a `Row` is `Expanded`; `ListView` in a `Column` is `Expanded`. A body that can be taller than the smallest screen scrolls (`SingleChildScrollView` / `ListView`). Content that should fill a tall screen but scroll on a short one: `LayoutBuilder` → `SingleChildScrollView` → `ConstrainedBox(minHeight: constraints.maxHeight)` → `IntrinsicHeight` → `Column` with a `Spacer`.
- **R5. Sizes are logical points, not fractions of the screen.** Flutter's logical pixels are "roughly the same visual size across all devices" (docs.flutter.dev/ui/adaptive-responsive/general): a bigger screen shows more content, it does not blow up text and icons. No `MediaQuery.sizeOf(context).width * 0.x` for a font, icon or padding, and no screen-scaling package (screenutil, sizer). A fraction of the width is allowed for a layout choice, or capped with `ConstrainedBox(maxWidth: …)`.
- **R6. Images and media keep their aspect ratio.** `AspectRatio` (the image's width ÷ height) or a `BoxFit` (`cover` for a full-width photo, `contain` for a logo) — never stretched by fixed width *and* height that do not match the image.
- **R7. Text follows the user's text size.** Never switch it off app-wide (`TextScaler.noScaling`, `textScaler: TextScaler.linear(1)`, `MediaQuery.withNoTextScaling` around the app) — an app may cap one widget (a tab label, a badge) with `MediaQuery.withClampedTextScaling`. No fixed `height` around text; labels in a button row use `FittedBox(fit: BoxFit.scaleDown)` or wrap. `maxLines`/ellipsis only where the app deliberately truncates (a list row preview) — list it in `mayTruncate` with the reason.
- **R8. Tap targets.** Two tap targets never partly cover each other (a button inside a tappable card is fine). A target smaller than 48×48 (Android) / 44×44 (iOS) is reported as minor `R8` — enlarging it changes the look, so it is not fixed in this run.
- **R9. The keyboard never covers the field being typed in.** Forms scroll so each field can sit above the keyboard; the `Scaffold`'s `resizeToAvoidBottomInset` stays true; `MediaQuery.viewInsetsOf` for the keyboard height. A bottom bar or a button pinned to the bottom may sit under the keyboard while it is open — that is how both platforms behave; it shows again when the keyboard closes.
- **R10. Wide windows (only when the app declares tablets or landscape).** At medium width and above, content is not a phone layout stretched to 1000+ pt: forms and reading text are capped (`Center` + `ConstrainedBox(maxWidth: 600)`), grids gain columns (`LayoutBuilder`), and a bottom navigation bar may become a `NavigationRail` (Material: bottom bar under 600, rail from 600 — docs.flutter.dev/ui/adaptive-responsive/general). Adding a whole new tablet layout is out of scope: a PROPOSAL.
- **R11. Orientation and form factors are the app's decision.** Test the orientations and devices the app declares (R0). Flutter advises against locking portrait (docs.flutter.dev/ui/adaptive-responsive/best-practices), but changing what an existing app supports is a product decision: a minor PROPOSAL, never a fix in this run.
- **R12. Read only what you need from MediaQuery.** `MediaQuery.sizeOf`, `paddingOf`, `viewInsetsOf` instead of `MediaQuery.of(context).size`: "this function will only rebuild the context when this specific attribute changes, not when any attribute changes" (api.flutter.dev, MediaQuery.sizeOf). Minor; fixed when the file is changed for another reason, or in the final audit.
- **R13. Same look where it already works.** A fix changes the layout only where a test proved it broken. On the device its baseline was taken on, the screen must look the same after the fix as on that baseline unless the defect showed there too — checked with `screen-diff` in the final audit (app-test skill section 7). No redesign, no new colours, fonts, spacing scale or widgets the app does not already use; no new package.

## Which widget for which defect

| Proven defect | Fix |
|---|---|
| `RenderFlex overflowed` in a Row | `Expanded`/`Flexible` around the text or field; or `Wrap` for a row of chips/buttons |
| `RenderFlex overflowed` in a Column | make the body scroll (`SingleChildScrollView`/`ListView`), or `Expanded` around the list |
| `Vertical viewport was given unbounded height` | `ListView` inside `Column` → `Expanded` |
| `InputDecorator … unbounded width` | `TextField` inside `Row` → `Expanded` |
| Text cut off in a fixed-height box | remove the height; let the content size it (`ConstrainedBox(minHeight:)` if a minimum is needed) |
| Button under the home indicator / nav bar | `bottomNavigationBar` + `SafeArea`, or `SafeArea` around the body |
| Content under the status bar | `SafeArea` (or an `AppBar`) |
| A width that only fits one phone | `double.infinity`/`Expanded` between margins; `ConstrainedBox(maxWidth:)` to cap |
| Stretched image | `AspectRatio` + `BoxFit` |
| A size scaled by the screen width | the same value in points (the value it has on the iPhone 17), capped where needed |
| Field under the keyboard | scrolling body; `resizeToAvoidBottomInset` true |
| Absolute `Positioned` layout | `Column`/`Row` with the same gaps; `Positioned` only for floating elements, from their nearest edge |
