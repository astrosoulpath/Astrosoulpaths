import 'dart:convert';
import 'package:http/http.dart' as http;
import '../config/api_config.dart';
import '../../features/auth/data/auth_session_store.dart';
import 'play_billing_coordinator.dart';

class BackendPlayVerificationApi implements PlayVerificationApi {
  BackendPlayVerificationApi(this.sessions, this.client);
  final AuthSessionStore sessions;
  final http.Client client;
  String? _owner;
  Future<Map<String, dynamic>> _request(
    String path, [
    Map<String, dynamic>? payload,
  ]) async {
    final session = await sessions.read();
    final owner = session?.user['id']?.toString();
    if (session == null ||
        owner == null ||
        (_owner != null && _owner != owner)) {
      throw StateError('ACCOUNT_CHANGED');
    }
    _owner = owner;
    final headers = {
      'Authorization': 'Bearer ${session.accessToken}',
      'Content-Type': 'application/json',
    };
    final uri = Uri.parse('${ApiConfig.baseUrl}/payments/play/$path');
    final response =
        await (payload == null
                ? client.get(uri, headers: headers)
                : client.post(uri, headers: headers, body: jsonEncode(payload)))
            .timeout(ApiConfig.requestTimeout);
    if ((await sessions.read())?.user['id']?.toString() != _owner) {
      throw StateError('ACCOUNT_CHANGED');
    }
    if (response.statusCode != 200) {
      throw StateError('PLAY_VERIFICATION_UNAVAILABLE');
    }
    final body = jsonDecode(response.body);
    if (body is! Map<String, dynamic>) {
      throw StateError('PLAY_RESPONSE_INVALID');
    }
    return body;
  }

  @override
  Future<Map<String, dynamic>> catalogue() => _request('catalogue');
  @override
  Future<Map<String, dynamic>> verify(String token) =>
      _request('verify', {'purchaseToken': token});
}
