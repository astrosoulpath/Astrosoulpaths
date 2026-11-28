/// APNs must exist before Firebase can map an iOS installation to an FCM token.
Future<String?> readyFcmToken({
  required bool requiresApns,
  required Future<String?> Function() readApns,
  required Future<String?> Function() readFcm,
}) async {
  if (requiresApns && await readApns() == null) return null;
  return readFcm();
}
