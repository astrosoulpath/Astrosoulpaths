import 'package:flutter/foundation.dart';

/// Distribution control only, never a server entitlement or purchase proof.
class PlayPurchasePolicy {
  static bool blockExternalDigitalPurchase({
    required bool release,
    required bool android,
    required bool web,
    required bool playDistribution,
  }) => release && android && !web && playDistribution;

  static void assertExternalPurchaseAllowed() {
    if (blockExternalDigitalPurchase(
      release: kReleaseMode,
      android: defaultTargetPlatform == TargetPlatform.android,
      web: kIsWeb,
      playDistribution: const bool.fromEnvironment(
        'PLAY_DISTRIBUTION',
        defaultValue: true,
      ),
    )) {
      throw StateError(
        'Purchases are unavailable in this Play build until approved billing is configured.',
      );
    }
  }
}
