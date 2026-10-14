// test/app_auditor_and_tester/fits_screen.dart — copied by app-auditor-and-tester; never edited by hand.
// Every screen size the app must fit (responsive skill R0) and what "fits" means — for an existing app: no AppKeys
// needed, tap targets are found by widget type.
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

class ScreenCase {
  const ScreenCase(this.name, this.size, this.top, this.bottom, {this.android = false});
  final String name;
  final Size size; // logical points
  final double top, bottom; // system insets: status bar (+ notch/island), home indicator or navigation bar
  final bool android; // which platform's tap-target minimum applies (48 dp Android, 44 pt iOS)
}

// Phones, smallest to largest — always.
const phoneCases = [
  ScreenCase('compact 320x568', Size(320, 568), 24, 0, android: true), // smallest Android phones
  ScreenCase('iPhone SE 375x667', Size(375, 667), 20, 0), // home button: no notch, no home indicator
  ScreenCase('iPhone 17 Pro 402x874', Size(402, 874), 62, 34),
  ScreenCase('Android 411x914', Size(411, 914), 24, 48, android: true), // three-button navigation bar
  ScreenCase('iPhone 17 Pro Max 440x956', Size(440, 956), 62, 34),
];
// The text sizes a phone of this case has: ×3 is iOS's accessibility range only — Android's largest font size is 2.0
// (200%), so an Android case stops at ×2 (responsive skill R0).
List<double> textScales(ScreenCase c) => c.android ? const [1, 2] : const [1, 2, 3];

// Only when the app declares landscape (Info.plist UISupportedInterfaceOrientations, AndroidManifest screenOrientation,
// no SystemChrome portrait lock): compact height (< 480) — Material window size classes.
const landscapeCases = [
  ScreenCase('iPhone SE landscape 667x375', Size(667, 375), 0, 0),
  ScreenCase('Android landscape 914x411', Size(914, 411), 24, 0, android: true),
];
// Only when the run tests tablet/iPad sizes — asked for at the start of the audit, never guessed from the project
// (responsive skill R0): medium width (600–839) and expanded width (≥ 840).
const tabletCases = [
  ScreenCase('iPad mini 744x1133', Size(744, 1133), 24, 20),
  ScreenCase('Android tablet 800x1280', Size(800, 1280), 24, 48, android: true),
  ScreenCase('iPad 13 landscape 1376x1032', Size(1376, 1032), 24, 20),
];

// The view as a device reports it: viewPadding = the system bars; padding = what is left of them above the keyboard
// (Flutter: padding = max(0, viewPadding − viewInsets)); viewInsets = the keyboard. Scaffold, SafeArea, AppBar,
// BottomNavigationBar and the FAB each read the one they read on a device.
// The text scale the screen is pumped at — every failure names it: "<case> text ×<scale>: …", the one form the plugin reads
// to tell a problem at the default text size on a normal phone from one only at a large text size.
double _scale = 1;
String _at(ScreenCase c) => '${c.name} text ×${_scale == _scale.roundToDouble() ? _scale.toInt() : _scale}';

void _apply(WidgetTester tester, ScreenCase c, double textScale, double keyboard) {
  _scale = textScale;
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = c.size;
  tester.view.viewPadding = FakeViewPadding(top: c.top, bottom: c.bottom);
  tester.view.padding = FakeViewPadding(top: c.top, bottom: (c.bottom - keyboard).clamp(0, c.bottom).toDouble());
  tester.view.viewInsets = FakeViewPadding(bottom: keyboard);
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
}

/// Pumps [app] on [c]. [textScale] 2 is Android 14's largest font size (200%); 3 is a stress margin for iOS's
/// accessibility sizes (the real largest iOS size is checked on the iPhone SE simulator). [keyboard] = its height.
Future<void> pumpScreen(WidgetTester tester, ScreenCase c, Widget app, {double textScale = 1, double keyboard = 0}) async {
  _apply(tester, c, textScale, keyboard);
  await tester.pumpWidget(app);
  await tester.pumpAndSettle();
}

/// Applies [c] (and [textScale], [keyboard]) to the app that is already on screen — for a screen reached by
/// navigating inside the pumped app instead of pumping the screen widget on its own.
Future<void> resizeTo(WidgetTester tester, ScreenCase c, {double textScale = 1, double keyboard = 0}) async {
  _apply(tester, c, textScale, keyboard);
  await tester.pumpAndSettle();
}

bool _tappable(Widget w) =>
    w is ButtonStyleButton ||
    w is IconButton ||
    w is FloatingActionButton ||
    w is Checkbox ||
    w is Switch ||
    w is Radio ||
    w is EditableText ||
    w is PopupMenuButton ||
    w is DropdownButton ||
    (w is ListTile && w.onTap != null) ||
    (w is InkWell && (w.onTap != null || w.onLongPress != null)) ||
    (w is GestureDetector && (w.onTap != null || w.onLongPress != null));

Rect _rect(RenderBox b) => b.localToGlobal(Offset.zero) & b.size;

// The render object that lays out both [a] and [b] side by side (their nearest common ancestor), or null.
RenderObject? _commonLayout(RenderObject a, RenderObject b) {
  final up = <RenderObject>{};
  for (RenderObject? x = a; x != null; x = x.parent) {
    up.add(x);
  }
  for (RenderObject? y = b; y != null; y = y.parent) {
    if (up.contains(y)) return y;
  }
  return null;
}

/// The screen on [c] fits (responsive skill R0):
/// - no overflow or layout error (R3, R4);
/// - every tap target (found by widget type), brought to the middle of its scroll view, is inside the screen and the
///   safe area (R2) — with [keyboard] open only the text fields are checked, against the keyboard (R9);
/// - no two tap targets that one Row, Column, Stack or Wrap lays out side by side partly overlap (R8) — a FAB or a
///   bar floating over scrolling content is not that, and one inside the other (a button on a card) is fine;
/// - with [fullText], no text is cut off — by maxLines, an ellipsis, a box too small for it, or a line too long —
///   except [mayTruncate] (R7).
/// Returns the tap targets smaller than the platform minimum (R8 — reported, not failed: enlarging one changes the look).
Future<List<String>> expectFitsScreen(WidgetTester tester, ScreenCase c,
    {bool fullText = true, List<String> mayTruncate = const []}) async {
  expect(tester.takeException(), isNull, reason: '${_at(c)}: overflow or layout error');
  final keyboard = tester.view.viewInsets.bottom;
  final screen = (Offset.zero & c.size).inflate(0.5);
  final safe = Rect.fromLTRB(0, c.top, c.size.width, c.size.height - (keyboard > c.bottom ? keyboard : c.bottom)).inflate(0.5);
  final targets = find.byWidgetPredicate(_tappable, skipOffstage: false);
  final small = <String>[], smallRects = <Rect>{};
  for (final e in targets.evaluate().toList()) {
    if (!e.mounted || e.renderObject is! RenderBox) continue; // gone after scrolling (a lazily built row)
    final isField = e.widget is EditableText;
    if (keyboard > 0 && !isField) continue;
    if (Scrollable.maybeOf(e) != null) {
      await Scrollable.ensureVisible(e, alignment: 0.5);
      await tester.pumpAndSettle();
    }
    if (!e.mounted) continue;
    final box = e.renderObject! as RenderBox;
    if (!box.hasSize || !box.attached) continue;
    final r = _rect(box);
    if (r.height > c.size.height || r.width > c.size.width) continue; // a container larger than the screen
    final what = '${e.widget.runtimeType} at $r';
    expect(screen.contains(r.topLeft) && screen.contains(r.bottomRight), isTrue, reason: '${_at(c)}: $what is outside the screen');
    expect(safe.contains(r.topLeft) && safe.contains(r.bottomRight), isTrue,
        reason: '${_at(c)}: $what is under ${keyboard > 0 ? 'the keyboard' : 'a system bar'} (safe area $safe)');
    final min = c.android ? 48.0 : 44.0;
    // one report per target: a button or InkWell builds its own GestureDetector with the same rect
    if (!isField && (r.width < min - 0.5 || r.height < min - 0.5) && smallRects.add(r)) small.add('${_at(c)}: $what is under $min×$min');
  }
  // Tap targets that one layout widget places side by side and that partly cover each other: a tap meant for one lands
  // on the other (v4: tab items 110 pt wide in a Row, overlapping by 11 pt on every phone).
  final boxes = [
    for (final e in targets.evaluate())
      if (e.renderObject is RenderBox && (e.renderObject! as RenderBox).hasSize && (e.renderObject! as RenderBox).attached) MapEntry(e.widget.runtimeType, e.renderObject! as RenderBox)
  ];
  for (var i = 0; i < boxes.length; i++) {
    for (var j = i + 1; j < boxes.length; j++) {
      final a = _rect(boxes[i].value), b = _rect(boxes[j].value), o = a.intersect(b);
      if (o.width <= 0.5 || o.height <= 0.5 || a.expandToInclude(b) == a || a.expandToInclude(b) == b) continue;
      final layout = _commonLayout(boxes[i].value, boxes[j].value);
      if (layout is! RenderFlex && layout is! RenderStack && layout is! RenderWrap) continue;
      fail('${_at(c)}: ${boxes[i].key} $a and ${boxes[j].key} $b overlap by ${o.width.toStringAsFixed(1)}×${o.height.toStringAsFixed(1)} pt in one ${layout.runtimeType}');
    }
  }
  if (!fullText || keyboard > 0) return small;
  for (final p in tester.renderObjectList<RenderParagraph>(find.byType(RichText))) {
    final text = p.text.toPlainText();
    if (text.trim().isEmpty || mayTruncate.contains(text)) continue;
    final cut = p.didExceedMaxLines ||
        p.getMinIntrinsicHeight(p.size.width) > p.size.height + 0.5 ||
        (!p.softWrap && p.getMaxIntrinsicWidth(double.infinity) > p.size.width + 0.5);
    expect(cut, isFalse, reason: '${_at(c)}: "$text" is cut off');
  }
  return small;
}
