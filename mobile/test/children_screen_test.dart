import 'package:crm_ecoles_mobile/data/student_progress_repository.dart';
import 'package:crm_ecoles_mobile/screens/children_screen.dart';
import 'package:crm_ecoles_mobile/screens/student_progress_screen.dart';
import 'package:crm_ecoles_mobile/state/language_controller.dart';
import 'package:crm_ecoles_mobile/state/school_selection_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'fakes.dart';

Future<void> pumpChildren(
  WidgetTester tester,
  FakeStudentProgressRepository repository,
) async {
  final language = LanguageController();
  final selection = SchoolSelectionController()..select(buildSchool());
  addTearDown(language.dispose);
  addTearDown(selection.dispose);

  await tester.pumpWidget(
    MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: language),
        ChangeNotifierProvider.value(value: selection),
        Provider<StudentProgressRepository>.value(value: repository),
      ],
      child: MaterialApp(
        home: Directionality(
          textDirection: TextDirection.ltr,
          child: const ChildrenScreen(),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('lists the children with their level', (tester) async {
    final repository = FakeStudentProgressRepository()
      ..children = [
        buildChild(id: 'c1', firstName: 'Lina', lastName: 'Benali'),
        buildChild(
          id: 'c2',
          firstName: 'Adam',
          lastName: 'Benali',
          level: '5AP',
        ),
      ];

    await pumpChildren(tester, repository);

    expect(find.text('Benali Lina'), findsOneWidget);
    expect(find.text('Benali Adam'), findsOneWidget);
    expect(find.text('4AP'), findsOneWidget);
    expect(find.text('5AP'), findsOneWidget);
  });

  testWidgets('opens the progress screen on tap', (tester) async {
    final repository = FakeStudentProgressRepository()
      ..children = [buildChild()];

    await pumpChildren(tester, repository);

    await tester.tap(find.text('Benali Lina'));
    await tester.pumpAndSettle();

    expect(find.byType(StudentProgressScreen), findsOneWidget);
    expect(find.text('Benali Lina'), findsOneWidget);
  });

  testWidgets('shows the empty message without children', (tester) async {
    await pumpChildren(tester, FakeStudentProgressRepository());

    expect(find.text('Aucun enfant.'), findsOneWidget);
  });

  testWidgets('shows retry on error', (tester) async {
    final repository = FakeStudentProgressRepository()
      ..error = Exception('boom');

    await pumpChildren(tester, repository);

    expect(find.text('Une erreur est survenue.'), findsOneWidget);
    expect(find.text('Réessayer'), findsOneWidget);
  });
}