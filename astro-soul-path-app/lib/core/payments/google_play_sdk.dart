import 'package:in_app_purchase/in_app_purchase.dart';
import 'play_billing_coordinator.dart';

class GooglePlaySdk implements PlayStoreGateway {
  GooglePlaySdk({required bool enabled, InAppPurchase? store})
    : _store = enabled
          ? (store ?? InAppPurchase.instance)
          : throw StateError('PLAY_BILLING_DISABLED');
  final InAppPurchase _store;
  final _products = <String, ProductDetails>{};
  @override
  Stream<List<StorePurchase>> get purchases => _store.purchaseStream.map(
    (items) => items
        .map(
          (item) => StorePurchase(
            item.productID,
            item.verificationData.serverVerificationData,
            item.status.name,
          ),
        )
        .toList(),
  );
  @override
  Future<List<StoreProduct>> products(Set<String> ids) async {
    if (!await _store.isAvailable()) throw StateError('PLAY_STORE_UNAVAILABLE');
    final result = await _store.queryProductDetails(ids);
    if (result.error != null || result.notFoundIDs.isNotEmpty) {
      throw StateError('PLAY_PRODUCT_UNAVAILABLE');
    }
    for (final item in result.productDetails) {
      _products[item.id] = item;
    }
    return result.productDetails
        .map((item) => StoreProduct(item.id, item.rawPrice, item.currencyCode))
        .toList();
  }

  @override
  Future<bool> buy(String product, String accountBinding) async {
    final details = _products[product];
    if (details == null ||
        !RegExp(r'^[a-f0-9]{64}$').hasMatch(accountBinding)) {
      throw StateError('PLAY_PRODUCT_UNAVAILABLE');
    }
    return _store.buyConsumable(
      purchaseParam: PurchaseParam(
        productDetails: details,
        applicationUserName: accountBinding,
      ),
      autoConsume: false,
    );
  }

  @override
  Future<void> restore() => _store.restorePurchases();
  @override
  Future<void> finalized(StorePurchase purchase) async {
    // Android-only: backend consumes after durable entitlement delivery. Consumption acknowledges the purchase.
    // Do not call client consume/ack on a token already finalized by the secure backend.
  }
}
