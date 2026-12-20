import 'package:crm_ecoles_mobile/app.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('shows the config missing screen without Supabase client', (
    tester,
  ) async {
    await tester.pumpWidget(const CrmEcolesRoot());

    expect(find.text('Configuration manquante'), findsOneWidget);
    expect(find.textContaining('--dart-define-from-file=env.json'),
        findsOneWidget);
  });
}