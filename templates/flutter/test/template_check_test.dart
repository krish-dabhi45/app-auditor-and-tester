import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'fits_screen.dart';

Widget app(Widget body, {PreferredSizeWidget? bar, Widget? bottom}) => MaterialApp(home: Scaffold(appBar: bar, body: body, bottomNavigationBar: bottom));
final good = app(
  SafeArea(top: false, child: ListView(children: [
    Row(children: [const Expanded(child: Text('A long label that has to wrap on a small phone instead of overflowing the row')), IconButton(onPressed: () {}, icon: const Icon(Icons.edit))]),
    for (var i = 0; i < 30; i++) ListTile(title: Text('Row $i'), onTap: () {}),
  ])),
  bar: AppBar(title: const Text('Good'), actions: [IconButton(onPressed: () {}, icon: const Icon(Icons.search))]),
  bottom: SafeArea(child: Padding(padding: const EdgeInsets.all(16), child: ElevatedButton(onPressed: () {}, child: const Text('Save')))),
);
Future<void> fails(WidgetTester t, ScreenCase c, Widget w, Pattern why, {double textScale = 1}) async {
  await pumpScreen(t, c, w, textScale: textScale);
  Object? err;
  try { await expectFitsScreen(t, c); } catch (e) { err = e; }
  expect(err, isA<TestFailure>(), reason: 'expected a failure on ${c.name}');
  expect(err.toString(), contains(why));
  expect(err.toString(), contains('${c.name} text ×${textScale.toInt()}:'), reason: 'every failure names its case and text size');
}

void main() {
  test('text x3 only on the iPhone cases: Android\'s largest font size is x2', () {
    for (final c in [...phoneCases, ...landscapeCases, ...tabletCases]) {
      expect(textScales(c), c.android ? [1, 2] : [1, 2, 3], reason: c.name);
    }
  });
  for (final c in phoneCases) {
    testWidgets('good screen fits ${c.name} at every text size it has', (t) async {
      for (final s in textScales(c)) {
        await pumpScreen(t, c, good, textScale: s);
        await expectFitsScreen(t, c, fullText: s == 1.0);
      }
    });
  }
  testWidgets('fixed-width row overflows the smallest phone', (t) async {
    await fails(t, phoneCases.first, app(Row(children: [SizedBox(width: 200, child: ElevatedButton(onPressed: () {}, child: const Text('A'))), SizedBox(width: 200, child: ElevatedButton(onPressed: () {}, child: const Text('B')))])), 'overflow or layout error');
  });
  testWidgets('text in a fixed-height box is cut off', (t) async {
    await fails(t, phoneCases.first, app(const SafeArea(child: SizedBox(height: 20, child: Text('This sentence is long enough to need two lines on a 320 point wide phone screen')))), 'is cut off');
  });
  testWidgets('a button pinned to the bottom without SafeArea sits under the home indicator', (t) async {
    await fails(t, phoneCases[2], app(Stack(children: [Positioned(left: 16, right: 16, bottom: 0, child: ElevatedButton(onPressed: () {}, child: const Text('Pay')))])), 'under a system bar');
  });
  testWidgets('two buttons that partly cover each other', (t) async {
    await fails(t, phoneCases[1], app(SafeArea(child: Stack(children: [Positioned(left: 10, top: 10, width: 120, height: 48, child: ElevatedButton(onPressed: () {}, child: const Text('One'))), Positioned(left: 100, top: 10, width: 120, height: 48, child: ElevatedButton(onPressed: () {}, child: const Text('Two')))]))), 'overlap by');
  });
  testWidgets('a screen reached by navigating, then resized', (t) async {
    await pumpScreen(t, phoneCases[2], MaterialApp(home: Builder(builder: (ctx) => Scaffold(body: Center(child: ElevatedButton(onPressed: () => Navigator.of(ctx).push(MaterialPageRoute(builder: (_) => good)), child: const Text('Open')))))));
    await t.tap(find.text('Open')); await t.pumpAndSettle();
    for (final c in phoneCases) { await resizeTo(t, c); await expectFitsScreen(t, c); }
  });
  testWidgets('small tap targets are reported, not failed', (t) async {
    await pumpScreen(t, phoneCases[0], app(SafeArea(child: Row(children: [InkWell(onTap: () {}, child: const SizedBox(width: 24, height: 24))]))));
    final small = await expectFitsScreen(t, phoneCases[0]);
    expect(small, hasLength(1), reason: small.join('\n')); expect(small.single, contains('under 48.0×48.0'));
  });

  // Common Flutter layouts that are correct on a device: none may fail (each was a false positive of an earlier version)
  final rows = [for (var i = 0; i < 30; i++) ListTile(title: Text('Row $i'), onTap: () {})];
  final tabs = BottomNavigationBar(items: const [BottomNavigationBarItem(icon: Icon(Icons.home), label: 'Home'), BottomNavigationBarItem(icon: Icon(Icons.list), label: 'List'), BottomNavigationBarItem(icon: Icon(Icons.person), label: 'Me')]);
  final fab = FloatingActionButton(onPressed: () {}, child: const Icon(Icons.add));
  final correct = <String, (ScreenCase, Widget, double)>{
    'Save in bottomNavigationBar, keyboard open': (phoneCases[1], app(const SafeArea(top: false, child: Padding(padding: EdgeInsets.all(16), child: TextField())), bar: AppBar(title: const Text('Form')), bottom: SafeArea(child: Padding(padding: const EdgeInsets.all(16), child: ElevatedButton(onPressed: () {}, child: const Text('Save'))))), 260),
    'pinned SliverAppBar over a list': (phoneCases[2], MaterialApp(home: Scaffold(body: CustomScrollView(slivers: [SliverAppBar(pinned: true, title: const Text('Items'), actions: [IconButton(onPressed: () {}, icon: const Icon(Icons.search))]), SliverSafeArea(top: false, sliver: SliverList(delegate: SliverChildListDelegate(rows)))]))), 0),
    'SliverAppBar not pinned': (phoneCases[2], MaterialApp(home: Scaffold(body: CustomScrollView(slivers: [SliverAppBar(title: const Text('Items'), actions: [IconButton(onPressed: () {}, icon: const Icon(Icons.search))]), SliverSafeArea(top: false, sliver: SliverList(delegate: SliverChildListDelegate(rows)))]))), 0),
    'FAB over a list': (phoneCases[2], MaterialApp(home: Scaffold(appBar: AppBar(title: const Text('L')), body: SafeArea(top: false, child: ListView(children: rows)), floatingActionButton: fab)), 0),
    'BottomNavigationBar with app bar actions': (phoneCases[2], MaterialApp(home: Scaffold(appBar: AppBar(title: const Text('T'), actions: [for (final i in [Icons.search, Icons.share, Icons.more_vert]) IconButton(onPressed: () {}, icon: Icon(i))]), body: SafeArea(top: false, child: ListView(children: rows)), bottomNavigationBar: tabs)), 0),
    'tabs with the keyboard open': (phoneCases[1], MaterialApp(home: Scaffold(body: const SafeArea(child: Padding(padding: EdgeInsets.all(16), child: TextField())), bottomNavigationBar: tabs)), 260),
    'FAB and BottomNavigationBar over a list': (phoneCases[2], MaterialApp(home: Scaffold(appBar: AppBar(title: const Text('L')), body: SafeArea(top: false, child: ListView(children: rows)), floatingActionButton: fab, bottomNavigationBar: tabs)), 0),
    'TextField with a suffix icon': (phoneCases[0], app(SafeArea(top: false, child: ListView(children: [Padding(padding: const EdgeInsets.all(16), child: TextField(decoration: InputDecoration(suffixIcon: IconButton(onPressed: () {}, icon: const Icon(Icons.clear)))))])), bar: AppBar(title: const Text('F'))), 0),
    'a list of 100 rows': (phoneCases[2], app(SafeArea(top: false, child: ListView(children: [for (var i = 0; i < 100; i++) ListTile(title: Text('Row $i'), onTap: () {})])), bar: AppBar(title: const Text('L'))), 0),
  };
  for (final e in correct.entries) {
    for (final c in [phoneCases[0], phoneCases[1], phoneCases[2], phoneCases[4]]) {
      testWidgets('correct: ${e.key} on ${c.name}', (t) async {
        await pumpScreen(t, c, e.value.$2, keyboard: e.value.$3 > 0 && c.size.height < 700 ? e.value.$3 : 0);
        await expectFitsScreen(t, c);
      });
    }
  }
  testWidgets('a button drawn under the status bar (no SafeArea, no AppBar) fails', (t) async {
    await fails(t, phoneCases[2], MaterialApp(home: Scaffold(body: Column(children: [const Text('Title under the notch'), ElevatedButton(onPressed: () {}, child: const Text('Go'))]))), 'under a system bar');
  });
  testWidgets('a field under the keyboard fails', (t) async {
    await pumpScreen(t, phoneCases[1], MaterialApp(home: Scaffold(resizeToAvoidBottomInset: false, body: Column(children: const [Spacer(), Padding(padding: EdgeInsets.all(16), child: TextField())]))), keyboard: 260);
    Object? err;
    try { await expectFitsScreen(t, phoneCases[1]); } catch (x) { err = x; }
    expect(err.toString(), contains('under the keyboard'));
  });
}
