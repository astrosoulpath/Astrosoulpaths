import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:astro_soul_path/core/payments/play_billing_coordinator.dart';
import 'package:astro_soul_path/core/payments/google_play_sdk.dart';

class FakeStore implements PlayStoreGateway {
  final stream = StreamController<List<StorePurchase>>.broadcast(sync: true);
  int buys = 0, finishes = 0, restores = 0;
  String? binding;
  String currency = 'USD';
  double price = 1;
  @override
  Stream<List<StorePurchase>> get purchases => stream.stream;
  @override
  Future<List<StoreProduct>> products(Set<String> ids) async => [
    StoreProduct(ids.single, price, currency),
  ];
  @override
  Future<bool> buy(String product, String accountBinding) async {
    buys++;
    binding = accountBinding;
    return true;
  }

  @override
  Future<void> restore() async {
    restores++;
  }

  @override
  Future<void> finalized(StorePurchase purchase) async {
    finishes++;
  }
}

class FakeApi implements PlayVerificationApi {
  List<Map<String, dynamic>>? quotes;
  String owner = 'synthetic-owner';
  int verifies = 0;
  bool retry = false, changeDuringVerify = false;
  @override
  Future<Map<String, dynamic>> catalogue() async => {
    'owner': owner,
    'binding': 'synthetic-binding',
    'products': [
      {
        'plan': 'DAILY_HOROSCOPE_MONTHLY',
        'productId': 'asp_horoscope_30d_v1',
        'amount': '1',
        'currency': 'USD',
        if (quotes != null) 'quotes': quotes,
      },
    ],
  };
  @override
  Future<Map<String, dynamic>> verify(String token) async {
    verifies++;
    if (changeDuringVerify) owner = 'other';
    return {
      'status': retry ? 'PROVIDER_RETRY' : 'ACTIVE',
      'fulfilled': true,
      'providerFinalized': !retry,
    };
  }
}

void main() {
  test(
    'explicit approved regional quote is used without changing base price metadata',
    () async {
      final s = FakeStore()
        ..price = 80
        ..currency = 'INR';
      final a = FakeApi()
        ..quotes = [
          {'amount': '80', 'currency': 'INR'},
        ];
      final c = PlayBillingCoordinator(s, a, enabled: true);
      await c.buy('DAILY_HOROSCOPE_MONTHLY');
      expect(s.buys, 1);
      final config = await a.catalogue();
      expect((config['products'] as List).single['amount'], '1');
      await c.dispose();
      await s.stream.close();
    },
  );
  test('native SDK factory is disabled before any platform connection', () {
    expect(() => GooglePlaySdk(enabled: false), throwsStateError);
  });
  test('coordinator defaults OFF', () async {
    final store = FakeStore(), api = FakeApi();
    final coordinator = PlayBillingCoordinator(store, api);
    await expectLater(coordinator.start(), throwsStateError);
    expect(store.buys, 0);
    expect(api.verifies, 0);
    await coordinator.dispose();
    await store.stream.close();
  });
  test(
    'approved price and canonical binding reach SDK only after catalogue checks',
    () async {
      final store = FakeStore(),
          api = FakeApi(),
          c = PlayBillingCoordinator(store, api, enabled: true);
      await c.buy('DAILY_HOROSCOPE_MONTHLY');
      expect(store.buys, 1);
      expect(store.binding, 'synthetic-binding');
      await c.dispose();
      await store.stream.close();
    },
  );
  for (final mode in ['price', 'currency']) {
    test(
      'unapproved $mode blocks purchase without silently changing pricing',
      () async {
        final s = FakeStore(), a = FakeApi();
        if (mode == 'price') {
          s.price = 2;
        } else {
          s.currency = 'INR';
        }
        final c = PlayBillingCoordinator(s, a, enabled: true);
        await expectLater(c.buy('DAILY_HOROSCOPE_MONTHLY'), throwsStateError);
        expect(s.buys, 0);
        await c.dispose();
        await s.stream.close();
      },
    );
  }
  test('pending event does not verify or deliver', () async {
    final s = FakeStore(),
        a = FakeApi(),
        c = PlayBillingCoordinator(FakeStore(), FakeApi(), enabled: false);
    await c.dispose();
    final live = PlayBillingCoordinator(s, a, enabled: true);
    await live.start();
    s.stream.add([
      const StorePurchase('asp_horoscope_30d_v1', 'synthetic', 'pending'),
    ]);
    await live.settle();
    expect(a.verifies, 0);
    expect(s.finishes, 0);
    await live.dispose();
    await s.stream.close();
  });
  test(
    'duplicate callbacks finish only once after server confirmation',
    () async {
      final s = FakeStore(),
          a = FakeApi(),
          c = PlayBillingCoordinator(s, a, enabled: true);
      await c.start();
      const p = StorePurchase(
        'asp_horoscope_30d_v1',
        'synthetic-token',
        'purchased',
      );
      s.stream.add([p, p]);
      await c.settle();
      expect(a.verifies, 1);
      expect(s.finishes, 1);
      await c.dispose();
      await s.stream.close();
    },
  );
  test(
    'provider retry is not completed; replay retries and then finalizes',
    () async {
      final s = FakeStore(),
          a = FakeApi()..retry = true,
          c = PlayBillingCoordinator(s, a, enabled: true);
      await c.start();
      const p = StorePurchase(
        'asp_horoscope_30d_v1',
        'synthetic-token',
        'purchased',
      );
      s.stream.add([p]);
      await c.settle();
      expect(s.finishes, 0);
      a.retry = false;
      s.stream.add([p]);
      await c.settle();
      expect(s.finishes, 1);
      expect(a.verifies, 2);
      await c.dispose();
      await s.stream.close();
    },
  );
  test(
    'account switch blocks new purchase and callback finalization',
    () async {
      final s = FakeStore(),
          a = FakeApi(),
          c = PlayBillingCoordinator(s, a, enabled: true);
      await c.start();
      a.owner = 'other';
      await expectLater(c.buy('DAILY_HOROSCOPE_MONTHLY'), throwsStateError);
      s.stream.add([
        const StorePurchase('asp_horoscope_30d_v1', 'synthetic', 'purchased'),
      ]);
      await c.settle();
      expect(s.buys, 0);
      expect(s.finishes, 0);
      await c.dispose();
      await s.stream.close();
    },
  );
  test(
    'account switch during server verification cannot finalize in another account',
    () async {
      final s = FakeStore(),
          a = FakeApi()..changeDuringVerify = true,
          c = PlayBillingCoordinator(s, a, enabled: true);
      await c.start();
      s.stream.add([
        const StorePurchase('asp_horoscope_30d_v1', 'synthetic', 'purchased'),
      ]);
      await c.settle();
      expect(s.finishes, 0);
      await c.dispose();
      await s.stream.close();
    },
  );
  test(
    'restore listens before querying store; cancellation never grants access',
    () async {
      final s = FakeStore(),
          a = FakeApi(),
          c = PlayBillingCoordinator(s, a, enabled: true);
      await c.restore();
      expect(s.restores, 1);
      s.stream.add([
        const StorePurchase('asp_horoscope_30d_v1', 'synthetic', 'canceled'),
      ]);
      await c.settle();
      expect(a.verifies, 0);
      expect(s.finishes, 0);
      await c.dispose();
      await s.stream.close();
    },
  );
}
