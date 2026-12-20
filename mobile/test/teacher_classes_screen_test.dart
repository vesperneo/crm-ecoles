import 'package:crm_ecoles_mobile/data/teacher_repository.dart';
import 'package:crm_ecoles_mobile/screens/teacher_class_screen.dart';
import 'package:crm_ecoles_mobile/screens/teacher_classes_screen.dart';
import 'package:crm_ecoles_mobile/state/language_controller.dart';
import 'package:crm_ecoles_mobile/state/school_selection_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'fakes.dart';

Future<void> pumpTeacherClasses(
  WidgetTester tester,
  FakeTeacherRepository repository,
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
        Provider<TeacherRepository>.value(value: repository),
      ],
      child: MaterialApp(
        home: Directionality(
          textDirection: TextDirection.ltr,
          child: const TeacherClassesScreen(),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('lists the classes with their level and year', (tester) async {
    final repository = FakeTeacherRepository()
      ..classes = [
        buildClass(id: 'c1', name: '4AP A'),
        buildClass(id: 'c2', name: '1AC B', level: '1AC', cycle: 'college'),
      ];

    await pumpTeacherClasses(tester, repository);

    expect(find.text('Classes'), findsOneWidget);
    expect(find.text('4AP A'), findsOneWidget);
    expect(find.text('1AC B'), findsOneWidget);
    expect(find.textContaining('2026-2027'), findsNWidgets(2));
  });

  testWidgets('opens the class screen on tap', (tester) async {
    final repository = FakeTeacherRepository()
      ..classes = [buildClass(name: '4AP A')]
      ..students = [buildEnrolledStudent()];

    await pumpTeacherClasses(tester, repository);

    await tester.tap(find.text('4AP A'));
    await tester.pumpAndSettle();

    expect(find.byType(TeacherClassScreen), findsOneWidget);
    expect(find.text('Benali Lina'), findsOneWidget);
  });

  testWidgets('shows the empty message without classes', (tester) async {
    await pumpTeacherClasses(tester, FakeTeacherRepository());

    expect(find.text('Aucune classe.'), findsOneWidget);
  });

  testWidgets('shows retry on error', (tester) async {
    final repository = FakeTeacherRepository()..error = Exception('boom');

    await pumpTeacherClasses(tester, repository);

    expect(find.text('Une erreur est survenue.'), findsOneWidget);
    expect(find.text('Réessayer'), findsOneWidget);
  });
}