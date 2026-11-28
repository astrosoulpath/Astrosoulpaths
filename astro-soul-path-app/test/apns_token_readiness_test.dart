import 'package:flutter_test/flutter_test.dart';
import '../lib/core/notifications/apns_token_readiness.dart';
void main() {
  test('missing iOS APNs never requests FCM', () async {
    var calls=0;
    final token=await readyFcmToken(requiresApns:true,readApns:()async=>null,readFcm:()async{calls++;return 'synthetic';});
    expect(token,isNull);expect(calls,0);
  });
  test('iOS with APNs requests FCM', () async {
    final token=await readyFcmToken(requiresApns:true,readApns:()async=>'synthetic-apns',readFcm:()async=>'synthetic-fcm');
    expect(token,'synthetic-fcm');
  });
  test('Android does not require APNs', () async {
    final token=await readyFcmToken(requiresApns:false,readApns:()async=>throw StateError('must not read APNs'),readFcm:()async=>'synthetic-fcm');
    expect(token,'synthetic-fcm');
  });
  test('APNs failure propagates without requesting FCM', () async {
    var calls=0;
    await expectLater(readyFcmToken(requiresApns:true,readApns:()async=>throw StateError('synthetic'),readFcm:()async{calls++;return 'synthetic';}),throwsStateError);
    expect(calls,0);
  });
}
