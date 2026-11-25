import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:permission_handler/permission_handler.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const channel = MethodChannel('flutter.baseflow.com/permissions/methods');
  final messenger = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  tearDown(() => messenger.setMockMethodCallHandler(channel, null));
  for (final permission in [Permission.camera, Permission.microphone]) {
    for (final status in [PermissionStatus.granted, PermissionStatus.denied, PermissionStatus.permanentlyDenied, PermissionStatus.restricted]) {
      test('${permission.value}: request preserves $status without hardware access', () async {
        messenger.setMockMethodCallHandler(channel, (call) async {
          expect(call.method, 'requestPermissions');
          expect(call.arguments, [permission.value]);
          return {permission.value: status.index};
        });
        expect(await permission.request(), status);
      });
    }
  }
  test('camera and microphone remain separate and denied microphone is not granted', () async {
    messenger.setMockMethodCallHandler(channel, (call) async {
      expect(call.arguments, [Permission.camera.value, Permission.microphone.value]);
      return {Permission.camera.value: PermissionStatus.granted.index, Permission.microphone.value: PermissionStatus.denied.index};
    });
    final response = await [Permission.camera, Permission.microphone].request();
    expect(response[Permission.camera], PermissionStatus.granted);
    expect(response[Permission.microphone], PermissionStatus.denied);
  });
}
