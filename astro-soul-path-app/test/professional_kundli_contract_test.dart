import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:astro_soul_path/features/auth/data/auth_session_store.dart';
import 'package:astro_soul_path/features/kundli/data/consultation_kundli_api.dart';
import 'package:astro_soul_path/features/kundli/data/kundli_api.dart';
import 'package:astro_soul_path/features/kundli/presentation/screens/astrologer_generate_kundli_screen.dart';

class _Sessions extends AuthSessionStore {
  @override
  Future<StoredAuthSession?> read() async => StoredAuthSession(
    accessToken: 'synthetic-token',
    refreshToken: '',
    role: 'ASTROLOGER',
    portal: 'astrologer',
    nextStep: '',
    user: {'id': 'synthetic-astrologer'},
    expiresIn: 3600,
  );
}

void main() {
  test(
    'professional request uses maintained consent contract and selected Hindi',
    () async {
      final key = ConsultationKundliApi.newRequestKey();
      final api = ConsultationKundliApi(
        enabled: true,
        sessions: _Sessions(),
        client: MockClient((request) async {
          expect(request.method, 'POST');
          expect(
            request.url.path,
            '/kundli/v1/consultations/synthetic-consultation/generate',
          );
          expect(jsonDecode(request.body), {'requestKey': key, 'lang': 'hi'});
          return http.Response(
            jsonEncode({
              'success': true,
              'data': {'savedRecordId': 'synthetic-saved'},
            }),
            201,
          );
        }),
      );
      expect(
        (await api.generate(
          'synthetic-consultation',
          key,
          language: 'hi',
        ))['savedRecordId'],
        'synthetic-saved',
      );
      api.close();
    },
  );
  test('disabled and unsupported-language requests never send', () async {
    var calls = 0;
    final client = MockClient((request) async {
      calls++;
      return http.Response('{}', 500);
    });
    final disabled = ConsultationKundliApi(
      enabled: false,
      sessions: _Sessions(),
      client: client,
    );
    await expectLater(
      disabled.generate('synthetic', ConsultationKundliApi.newRequestKey()),
      throwsA(isA<ConsultationKundliException>()),
    );
    final enabled = ConsultationKundliApi(
      enabled: true,
      sessions: _Sessions(),
      client: client,
    );
    expect(
      () => enabled.generate(
        'synthetic',
        ConsultationKundliApi.newRequestKey(),
        language: 'unsupported',
      ),
      throwsA(isA<ConsultationKundliException>()),
    );
    expect(calls, 0);
    enabled.close();
  });
  test('expired entitlement remains a server denial', () async {
    final api = ConsultationKundliApi(
      enabled: true,
      sessions: _Sessions(),
      client: MockClient((_) async => http.Response('{"success":false}', 403)),
    );
    await expectLater(
      api.generate('synthetic', ConsultationKundliApi.newRequestKey()),
      throwsA(isA<ConsultationKundliException>()),
    );
    api.close();
  });
  test('legacy arbitrary-birth helper never calls retired endpoint', () async {
    var calls = 0;
    final api = KundliApi(
      client: MockClient((_) async {
        calls++;
        return http.Response('{}', 500);
      }),
      sessionStore: _Sessions(),
    );
    // Compatibility helper is intentionally fail-closed; entry UI uses consultation API.
    // ignore: deprecated_member_use_from_same_package
    await expectLater(
      api.generateProfessionalKundli(
        name: 'Synthetic',
        gender: 'OTHER',
        birthPlace: 'Synthetic',
        dob: '1995-08-15',
        tob: '10:30',
        latitude: 25.59,
        longitude: 85.13,
        timezone: 5.5,
      ),
      throwsA(isA<KundliApiException>()),
    );
    expect(calls, 0);
    api.close();
  });
  testWidgets(
    'professional entry defaults OFF without network or birth overrides',
    (tester) async {
      await tester.pumpWidget(
        const MaterialApp(home: AstrologerGenerateKundliScreen()),
      );
      expect(find.textContaining('not activated'), findsOneWidget);
      expect(find.byType(TextFormField), findsNothing);
    },
  );
}
