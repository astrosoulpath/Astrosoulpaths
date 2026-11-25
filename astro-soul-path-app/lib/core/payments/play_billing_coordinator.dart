import 'dart:async';

class StoreProduct {
  const StoreProduct(this.id, this.price, this.currency);
  final String id;
  final double price;
  final String currency;
}

class StorePurchase {
  const StorePurchase(this.product, this.token, this.state);
  final String product;
  final String token;
  final String state;
}

abstract interface class PlayStoreGateway {
  Stream<List<StorePurchase>> get purchases;
  Future<List<StoreProduct>> products(Set<String> ids);
  Future<bool> buy(String product, String accountBinding);
  Future<void> restore();
  Future<void> finalized(StorePurchase purchase);
}

abstract interface class PlayVerificationApi {
  Future<Map<String, dynamic>> catalogue();
  Future<Map<String, dynamic>> verify(String token);
}

class PlayBillingCoordinator {
  PlayBillingCoordinator(this.store, this.api, {this.enabled = false});
  final PlayStoreGateway store;
  final PlayVerificationApi api;
  final bool enabled;
  final _states = StreamController<String>.broadcast();
  Stream<String> get states => _states.stream;
  final _verified = <String>{};
  StreamSubscription<List<StorePurchase>>? _subscription;
  Future<void> _queue = Future.value();
  bool _closed = false;
  String? _owner;
  Map<String, dynamic>? _catalogue;
  Future<void> start() async {
    if (!enabled || _closed) throw StateError('PLAY_BILLING_DISABLED');
    if (_subscription != null) return;
    final config = await api.catalogue();
    if (config['owner'] is! String ||
        config['binding'] is! String ||
        config['products'] is! List) {
      throw StateError('PLAY_CONFIGURATION_UNAVAILABLE');
    }
    _catalogue = config;
    _owner = config['owner'] as String;
    _subscription = store.purchases.listen(
      (items) {
        for (final item in items) {
          _queue = _queue.then((_) => _process(item)).catchError((Object _) {
            if (!_closed) _states.add('VERIFICATION_RETRY');
          });
        }
      },
      onError: (Object _) {
        if (!_closed) _states.add('STORE_RETRY');
      },
    );
  }

  Future<void> buy(String plan) async {
    await start();
    final fresh = await api.catalogue();
    if (fresh['owner'] != _owner ||
        fresh['binding'] != _catalogue!['binding']) {
      throw StateError('ACCOUNT_CHANGED');
    }
    final products = (_catalogue!['products'] as List)
        .cast<Map<String, dynamic>>();
    final match = products.where((item) => item['plan'] == plan).toList();
    if (match.length != 1) throw StateError('PRODUCT_NOT_AVAILABLE');
    final config = match.single;
    final options = await store.products({config['productId'] as String});
    final quotes = config['quotes'] is List
        ? config['quotes'] as List
        : [config];
    if (options.length != 1 ||
        options.single.id != config['productId'] ||
        !quotes.any(
          (quote) =>
              quote['currency'] == options.single.currency &&
              double.tryParse(quote['amount'].toString()) ==
                  options.single.price,
        )) {
      throw StateError('APPROVED_PRICE_MISMATCH');
    }
    if (!await store.buy(options.single.id, _catalogue!['binding'] as String)) {
      throw StateError('PURCHASE_NOT_STARTED');
    }
  }

  Future<void> _process(StorePurchase purchase) async {
    if (_closed) return;
    if (purchase.state == 'pending') {
      _states.add('PENDING');
      return;
    }
    if (!['purchased', 'restored'].contains(purchase.state)) {
      _states.add('CANCELLED_OR_FAILED');
      return;
    }
    if (_verified.contains(purchase.token)) return;
    final fresh = await api.catalogue();
    if (_closed ||
        fresh['owner'] != _owner ||
        fresh['binding'] != _catalogue!['binding']) {
      throw StateError('ACCOUNT_CHANGED');
    }
    if (!(fresh['products'] as List).any(
      (item) => item['productId'] == purchase.product,
    )) {
      throw StateError('PRODUCT_NOT_AVAILABLE');
    }
    final result = await api.verify(purchase.token);
    if (_closed) return;
    final after = await api.catalogue();
    if (after['owner'] != _owner ||
        after['binding'] != _catalogue!['binding']) {
      throw StateError('ACCOUNT_CHANGED');
    }
    if (result['fulfilled'] == true &&
        result['providerFinalized'] == true &&
        ['ACTIVE', 'EXPIRED'].contains(result['status'])) {
      await store.finalized(
        purchase,
      ); // Server consumption is authoritative; no double consume.
      _verified.add(purchase.token);
      _states.add(result['status'] as String);
    } else {
      _states.add(
        result['status'] == 'PENDING' ? 'PENDING' : 'VERIFICATION_RETRY',
      );
    }
  }

  Future<void> restore() async {
    await start();
    await store.restore();
  }

  Future<void> settle() =>
      _queue; // Deterministic synthetic test seam, no timer-based races.
  Future<void> dispose() async {
    _closed = true;
    await _subscription?.cancel();
    await _queue;
    await _states.close();
  }
}
