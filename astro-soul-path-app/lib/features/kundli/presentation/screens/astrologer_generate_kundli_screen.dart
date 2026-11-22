import 'package:flutter/material.dart';
import '../../../astrologer/presentation/screens/astrologer_customer_history_screen.dart';
import '../../data/consultation_kundli_api.dart';
import 'consultation_kundli_consent_screen.dart';

/// Uses the assigned customer's consented profile, never arbitrary overrides.
class AstrologerGenerateKundliScreen extends StatelessWidget {
  const AstrologerGenerateKundliScreen({
    super.key,
    this.consultationId,
    this.api,
    this.enabled = consultationKundliV1Enabled,
  });
  final String? consultationId;
  final bool enabled;
  final ConsultationKundliApi? api;
  @override
  Widget build(BuildContext context) {
    if (!enabled) {
      return Scaffold(
        appBar: AppBar(title: const Text('Professional Kundli')),
        body: const Padding(
          padding: EdgeInsets.all(20),
          child: Text(
            'Professional consultation Kundli is not activated. Your saved reports and subscription remain available.',
          ),
        ),
      );
    }
    final id = consultationId?.trim() ?? '';
    if (id.isNotEmpty) {
      return ConsultationKundliConsentScreen(
        consultationId: id,
        enabled: enabled,
        api: api,
      );
    }
    return const AstrologerCustomerHistoryScreen(kundliSelection: true);
  }
}
