import 'package:crm_ecoles_mobile/data/school_repository.dart';
import 'package:crm_ecoles_mobile/screens/school_picker_screen.dart';
import 'package:crm_ecoles_mobile/state/auth_controller.dart';
import 'package:crm_ecoles_mobile/state/language_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fakes.dart';

Future<SchoolSummary?> pumpPicker(
  WidgetTester tester, {
  List<SchoolSummary>? schools,
}) async {
  SchoolSummary? selected;
  final language = LanguageController();
  final auth = AuthController(FakeAuthService());
  addTearDown(language.dispose);
  addTearDown(auth.dispose);

  await tester.pumpWidget(
    MaterialApp(
      home: Directionality(
        textDirection: TextDirection.ltr,
        child: SchoolPickerScreen(
          strings: language.strings,
          language: language,
          auth: auth,
          schools: schools ??
              [
                buildSchool(
                  id: 'a',
                  name: 'Ecole Atlas',
                  roles: const ['direction', 'parent'],
                ),
                buildSchool(id: 'b', name: 'Ecole Nour', roles: const ['enseignant']),
              ],
          onSelect: (school) => selected = school,
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();

  return selected;
}

void main() {
  testWidgets('lists schools with localized role labels', (tester) async {
    await pumpPicker(tester);

    expect(find.text('Mes écoles'), findsOneWidget);
    expect(find.text('Ecole Atlas'), findsOneWidget);
    expect(find.text('Ecole Nour'), findsOneWidget);
    expect(find.text('Direction · Parent'), findsOneWidget);
    expect(find.text('Enseignant'), findsOneWidget);
  });

  testWidgets('calls onSelect with the tapped school', (tester) async {
    SchoolSummary? selected;
    final language = LanguageController();
    final auth = AuthController(FakeAuthService());
    addTearDown(language.dispose);
    addTearDown(auth.dispose);

    await tester.pumpWidget(
      MaterialApp(
        home: Directionality(
          textDirection: TextDirection.ltr,
          child: SchoolPickerScreen(
            strings: language.strings,
            language: language,
            auth: auth,
            schools: [buildSchool(id: 'a', name: 'Ecole Atlas')],
            onSelect: (school) => selected = school,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Ecole Atlas'));
    await tester.pumpAndSettle();

    expect(selected?.id, 'a');
  });
}