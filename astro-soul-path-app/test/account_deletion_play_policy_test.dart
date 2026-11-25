import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:astro_soul_path/core/payments/play_purchase_policy.dart';
import 'package:astro_soul_path/features/customer/presentation/screens/delete_account_screen.dart';

void main() {
  Future<void> open(
    WidgetTester tester, {
    bool enabled = true,
    Future<Map<String, dynamic>> Function(String, String)? submit,
  }) async {
    await tester.pumpWidget(
      MaterialApp(
        home: DeleteAccountScreen(
          loadReadiness: () async => {'success': true, 'enabled': enabled},
          submitRequest: submit,
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  test(
    'Play Android release blocks external digital and mixed-wallet purchases',
    () {
      expect(
        PlayPurchasePolicy.blockExternalDigitalPurchase(
          release: true,
          android: true,
          web: false,
          playDistribution: true,
        ),
        isTrue,
      );
    },
  );
  for (final mode in ['debug', 'web', 'non-Play', 'other-platform']) {
    test('$mode keeps existing non-Play purchase policy', () {
      expect(
        PlayPurchasePolicy.blockExternalDigitalPurchase(
          release: mode != 'debug',
          android: mode != 'other-platform',
          web: mode == 'web',
          playDistribution: mode != 'non-Play',
        ),
        isFalse,
      );
    });
  }
  testWidgets(
    'disabled service records no request and does not show completion',
    (tester) async {
      var calls = 0;
      await open(
        tester,
        enabled: false,
        submit: (_, _) async {
          calls++;
          return {};
        },
      );
      expect(find.textContaining('not enabled'), findsOneWidget);
      expect(
        tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
        isNull,
      );
      expect(calls, 0);
    },
  );
  testWidgets('exact confirmation required before any request', (tester) async {
    var calls = 0;
    await open(
      tester,
      submit: (_, _) async {
        calls++;
        return {};
      },
    );
    await tester.enterText(find.byType(TextField).last, 'DELETE');
    await tester.pump();
    expect(
      tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
      isNull,
    );
    expect(calls, 0);
  });
  for (final role in ['Customer', 'Astrologer']) {
    testWidgets('$role request accepted once, not falsely reported as erased', (
      tester,
    ) async {
      var calls = 0;
      await open(
        tester,
        submit: (confirmation, _) async {
          expect(confirmation, 'DELETE MY ACCOUNT');
          calls++;
          return {
            'success': true,
            'status': 'REQUESTED',
            'accountAccess': 'DISABLED',
            'erasureCompleted': false,
          };
        },
      );
      await tester.enterText(find.byType(TextField).last, 'DELETE MY ACCOUNT');
      await tester.pump();
      await tester.ensureVisible(find.byType(FilledButton));
      await tester.tap(find.byType(FilledButton));
      await tester.pumpAndSettle();
      expect(
        find.textContaining('deletion is not yet complete'),
        findsOneWidget,
      );
      expect(calls, 1);
      expect(
        tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
        isNull,
      );
    });
  }
  testWidgets('authentication failure does not report accepted deletion', (
    tester,
  ) async {
    await open(
      tester,
      submit: (_, _) async => throw StateError('synthetic rejected'),
    );
    await tester.enterText(find.byType(TextField).last, 'DELETE MY ACCOUNT');
    await tester.pump();
    await tester.ensureVisible(find.byType(FilledButton));
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();
    expect(
      find.textContaining('No confirmed deletion request'),
      findsOneWidget,
    );
  });
  testWidgets('malformed receipt is rejected and password is cleared', (
    tester,
  ) async {
    await open(tester, submit: (_, _) async => {'success': true});
    await tester.enterText(find.byType(TextField).first, 'synthetic-password');
    await tester.enterText(find.byType(TextField).last, 'DELETE MY ACCOUNT');
    await tester.pump();
    await tester.ensureVisible(find.byType(FilledButton));
    await tester.tap(find.byType(FilledButton));
    await tester.pumpAndSettle();
    expect(
      find.textContaining('No confirmed deletion request'),
      findsOneWidget,
    );
    expect(
      tester.widget<TextField>(find.byType(TextField).first).controller!.text,
      isEmpty,
    );
  });
  testWidgets(
    'leaving screen during a pending request does not touch disposed controllers',
    (tester) async {
      final pending = Completer<Map<String, dynamic>>();
      await open(tester, submit: (_, _) => pending.future);
      await tester.enterText(find.byType(TextField).last, 'DELETE MY ACCOUNT');
      await tester.pump();
      await tester.ensureVisible(find.byType(FilledButton));
      await tester.tap(find.byType(FilledButton));
      await tester.pump();
      await tester.pumpWidget(const MaterialApp(home: SizedBox.shrink()));
      pending.complete({
        'success': true,
        'status': 'REQUESTED',
        'accountAccess': 'DISABLED',
        'erasureCompleted': false,
      });
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    },
  );
}
