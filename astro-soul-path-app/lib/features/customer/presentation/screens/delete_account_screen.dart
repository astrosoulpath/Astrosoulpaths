import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/material.dart';
import '../../../auth/data/auth_session_store.dart';
import '../../../profile/data/profile_api.dart';

/// Requests erasure; does not misrepresent retention review as completed deletion.
class DeleteAccountScreen extends StatefulWidget {
  const DeleteAccountScreen({
    super.key,
    this.loadReadiness,
    this.submitRequest,
  });
  final Future<Map<String, dynamic>> Function()? loadReadiness;
  final Future<Map<String, dynamic>> Function(
    String confirmation,
    String password,
  )?
  submitRequest;
  @override
  State<DeleteAccountScreen> createState() => _DeleteAccountScreenState();
}

class _DeleteAccountScreenState extends State<DeleteAccountScreen> {
  final _api = ProfileApi();
  final _confirmation = TextEditingController();
  final _password = TextEditingController();
  bool _busy = false;
  bool _enabled = false;
  bool _accepted = false;
  String _message = 'Checking request availability…';
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final body =
          await (widget.loadReadiness ?? _api.deletionRequestAvailability)();
      if (mounted) {
        setState(() {
          _enabled = body['enabled'] == true;
          _message = _enabled
              ? 'Identity verification is required.'
              : 'Deletion requests are not enabled. Contact support; no request has been recorded.';
        });
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _message =
              'Availability could not be verified. No request has been recorded.',
        );
      }
    }
  }

  Future<Map<String, dynamic>> _request(
    String confirmation,
    String password,
  ) async {
    final user = FirebaseAuth.instance.currentUser;
    if (user == null) throw StateError('Sign in required');
    final uid = user.uid;
    if (user.providerData.any((value) => value.providerId == 'google.com')) {
      await user.reauthenticateWithProvider(GoogleAuthProvider());
    } else if (user.email != null &&
        user.providerData.any((value) => value.providerId == 'password')) {
      await user.reauthenticateWithCredential(
        EmailAuthProvider.credential(email: user.email!, password: password),
      );
    } else if (user.providerData.any((value) => value.providerId == 'phone')) {
      final proof = await user.getIdTokenResult(true);
      if (proof.authTime == null ||
          DateTime.now().difference(proof.authTime!).inSeconds > 300) {
        throw StateError(
          'Verify your phone again through the existing sign-in flow.',
        );
      }
    } else {
      throw StateError('Supported reauthentication required');
    }
    if (FirebaseAuth.instance.currentUser?.uid != uid) {
      throw StateError('Account changed');
    }
    final token = await user.getIdToken(true);
    if (token == null) throw StateError('Reauthentication required');
    return _api.requestAccountDeletion(
      firebaseIdToken: token,
      confirmation: confirmation,
    );
  }

  Future<void> _submit() async {
    if (_busy ||
        _accepted ||
        !_enabled ||
        _confirmation.text != 'DELETE MY ACCOUNT') {
      return;
    }
    setState(() {
      _busy = true;
      _message = '';
    });
    try {
      final result = await (widget.submitRequest ?? _request)(
        _confirmation.text,
        _password.text,
      );
      if (result['success'] != true ||
          result['status'] != 'REQUESTED' ||
          result['accountAccess'] != 'DISABLED' ||
          result['erasureCompleted'] != false) {
        throw StateError('Unverified outcome');
      }
      if (mounted) {
        setState(() {
          _accepted = true;
          _message =
              'Deletion request recorded. Account access disabled. Data erasure is pending retention and provider cleanup; deletion is not yet complete.';
        });
      }
      if (widget.submitRequest == null) {
        try {
          if (result['trackingProof'] is String) {
            await const FlutterSecureStorage().write(
              key: 'asp_deletion_tracking',
              value: result['trackingProof'] as String,
            );
          }
        } finally {
          try {
            await AuthSessionStore().clear();
          } finally {
            await FirebaseAuth.instance.signOut();
          }
        }
      }
    } catch (_) {
      if (mounted && !_accepted) {
        setState(
          () => _message =
              'No confirmed deletion request. Reauthenticate the same account. If the connection failed after submission, contact support to verify the request before retrying.',
        );
      }
    } finally {
      if (mounted) {
        _password.clear();
        setState(() => _busy = false);
      }
    }
  }

  @override
  void dispose() {
    _confirmation.dispose();
    _password.dispose();
    _api.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Delete Account')),
    body: ListView(
      padding: const EdgeInsets.all(20),
      children: [
        const Text(
          'Request account and associated data deletion',
          style: TextStyle(fontSize: 22),
        ),
        const Text(
          'Customers and Astrologers must verify the same account again. Requesting disables account access. Financial, consultation, dispute and audit records require retention review. No automatic refund, payout or subscription cancellation occurs. Contact support for retention reasons and completion timing.',
        ),
        TextField(
          controller: _password,
          obscureText: true,
          enabled: !_busy && !_accepted,
          autofillHints: const [AutofillHints.password],
          decoration: const InputDecoration(
            labelText: 'Email password (Google uses secure reauthentication)',
          ),
        ),
        TextField(
          controller: _confirmation,
          enabled: !_busy && !_accepted,
          decoration: const InputDecoration(
            labelText: 'Type DELETE MY ACCOUNT',
          ),
          onChanged: (_) => setState(() {}),
        ),
        FilledButton(
          onPressed:
              _enabled &&
                  !_busy &&
                  !_accepted &&
                  _confirmation.text == 'DELETE MY ACCOUNT'
              ? _submit
              : null,
          child: Text(
            _busy ? 'Verifying…' : 'Verify identity and request deletion',
          ),
        ),
        Semantics(liveRegion: true, child: Text(_message)),
        TextButton(
          onPressed: _busy
              ? null
              : () async {
                  try {
                    final proof = await const FlutterSecureStorage().read(
                      key: 'asp_deletion_tracking',
                    );
                    if (proof == null) throw StateError('Proof required');
                    final result = await _api.deletionStatus(proof);
                    if (mounted) {
                      setState(
                        () => _message =
                            'Deletion request status: ${result['status']?['state'] ?? 'unavailable'}',
                      );
                    }
                  } catch (_) {
                    if (mounted) {
                      setState(
                        () => _message =
                            'Status unavailable. Use verified account recovery or contact support.',
                      );
                    }
                  }
                },
          child: const Text('Check deletion request status'),
        ),
        TextButton(
          onPressed: _busy ? null : () => Navigator.of(context).pop(),
          child: const Text('Close'),
        ),
      ],
    ),
  );
}
