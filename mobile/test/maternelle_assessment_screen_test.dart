import 'package:crm_ecoles_mobile/data/teacher_repository.dart';
import 'package:crm_ecoles_mobile/screens/maternelle_assessment_screen.dart';
import 'package:crm_ecoles_mobile/state/language_controller.dart';
import 'package:crm_ecoles_mobile/state/school_selection_controller.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import 'fakes.dart';

Future<FakeTeacherRepository> pumpMaternelle(
  WidgetTester tester, {
  FakeTeacherRepository? repository,
}) async {
  final repo = repository ?? FakeTeacherRepository();
  final language = LanguageController();
  final selection = SchoolSelectionController()..select(buildSchool());
  addTearDown(language.dispose);
  addTearDown(selection.dispose);

  await tester.pumpWidget(
    MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: language),
        ChangeNotifierProvider.value(value: selection),
        Provider<TeacherRepository>.value(value: repo),
      ],
      child: MaterialApp(
        home: Directionality(
          textDirection: TextDirection.ltr,
          child: MaternelleAssessmentScreen(
            item: buildClass(cycle: 'maternelle', name: 'GS A', level: 'GS'),
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return repo;
}

void main() {
  testWidgets('shows the empty-catalog message when no competencies', (
    tester,
  ) async {
    await pumpMaternelle(tester);

    expect(
      find.text(
        'Aucune compétence active. Initialisez le catalogue depuis le web.',
      ),
      findsOneWidget,
    );
  });

  testWidgets('lists competencies by domain and saves levels', (
    tester,
  ) async {
    final repository = FakeTeacherRepository()
      ..students = [
        buildEnrolledStudent(id: 's1', firstName: 'Inès', lastName: 'Mat'),
      ]
      ..competencies = [
        const MaternelleCompetency(
          id: 'c1',
          domain: 'Langage oral',
          label: 'Comprendre',
        ),
        const MaternelleCompetency(
          id: 'c2',
          domain: 'Nombre',
          label: 'Compter',
        ),
      ];
    await pumpMaternelle(tester, repository: repository);

    expect(find.text('Sélectionnez un élève.'), findsOneWidget);

    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Mat Inès').last);
    await tester.pumpAndSettle();

    expect(find.text('Langage oral'), findsOneWidget);
    expect(find.text('Nombre'), findsOneWidget);
    expect(find.text('Comprendre'), findsOneWidget);
    expect(find.text('Compter'), findsOneWidget);
    expect(find.text('Non acquis'), findsNWidgets(2));
    expect(find.text('Acquis'), findsNWidgets(2));

    await tester.tap(find.text('Acquis').first);
    await tester.pumpAndSettle();

    await tester.tap(find.text('Enregistrer les évaluations'));
    await tester.pumpAndSettle();

    expect(repository.assessmentCalls, hasLength(1));
    expect(repository.assessmentCalls.first['studentId'], 's1');
    expect(
      (repository.assessmentCalls.first['levels'] as Map)[
          'c1'],
      AcquisitionLevel.a,
    );
    expect(find.text('Évaluations enregistrées.'), findsOneWidget);
  });
}