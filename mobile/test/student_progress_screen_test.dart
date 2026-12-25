import 'package:crm_ecoles_mobile/data/student_progress_repository.dart';
import 'package:crm_ecoles_mobile/screens/student_progress_screen.dart';
import 'package:crm_ecoles_mobile/state/language_controller.dart';
import 'package:crm_ecoles_mobile/state/school_selection_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'fakes.dart';

Future<void> pumpProgress(
  WidgetTester tester,
  FakeStudentProgressRepository repository, {
  ChildSummary? student,
}) async {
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
          child: StudentProgressScreen(student: student ?? buildChild()),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('shows absences by default with status badges', (tester) async {
    final repository = FakeStudentProgressRepository()
      ..absences = [
        const AbsenceRow(date: '2026-10-05', status: 'absent'),
        const AbsenceRow(
          date: '2026-10-06',
          status: 'justified',
          notes: 'malade',
        ),
      ];

    await pumpProgress(tester, repository);

    expect(find.text('Absences'), findsOneWidget);
    expect(find.text('2026-10-05'), findsOneWidget);
    expect(find.text('Absent'), findsOneWidget);
    expect(find.text('Justifié'), findsOneWidget);
    expect(find.text('malade'), findsOneWidget);
  });

  testWidgets('shows grades with value, coefficient and semester', (
    tester,
  ) async {
    final repository = FakeStudentProgressRepository()
      ..grades = [
        const GradeRow(
          subject: 'Mathématiques',
          value: 14.5,
          coefficient: 2,
          term: 1,
        ),
      ];

    await pumpProgress(tester, repository);

    await tester.tap(find.text('Notes'));
    await tester.pumpAndSettle();

    expect(find.text('Mathématiques — 14.5/20'), findsOneWidget);
    expect(find.textContaining('Coef. 2'), findsOneWidget);
    expect(find.textContaining('Semestre 1'), findsOneWidget);
  });

  testWidgets('shows homework with class and due date', (tester) async {
    final repository = FakeStudentProgressRepository()
      ..homework = [
        const HomeworkRow(
          id: 'h1',
          title: 'Exercices p.12',
          dueDate: '2026-10-10',
          className: '4AP A',
        ),
      ];

    await pumpProgress(tester, repository);

    await tester.tap(find.text('Devoirs'));
    await tester.pumpAndSettle();

    expect(find.text('Exercices p.12'), findsOneWidget);
    expect(find.textContaining('4AP A'), findsOneWidget);
    expect(find.textContaining('2026-10-10'), findsOneWidget);
  });

  testWidgets('bulletin shows subjects, overall and absences', (tester) async {
    final repository = FakeStudentProgressRepository()
      ..subjects = [
        const BulletinSubject(
          subject: 'Français',
          average: 16,
          coefficientSum: 2,
          gradesCount: 1,
        ),
        const BulletinSubject(
          subject: 'Mathématiques',
          average: 12,
          coefficientSum: 2,
          gradesCount: 2,
        ),
      ]
      ..absencesSummary = const BulletinAbsences(total: 3, justified: 1);

    await pumpProgress(tester, repository);

    await tester.tap(find.text('Bulletin'));
    await tester.pumpAndSettle();

    expect(find.text('Français — 16/20'), findsOneWidget);
    expect(find.text('Mathématiques — 12/20'), findsOneWidget);
    expect(find.text('Moyenne générale : 14'), findsOneWidget);
    expect(find.textContaining('Absences : 3'), findsOneWidget);
    expect(find.textContaining('Justifiées : 1'), findsOneWidget);
  });

  testWidgets('switching semester reloads the bulletin', (tester) async {
    final repository = FakeStudentProgressRepository()
      ..subjects = [
        const BulletinSubject(
          subject: 'Arabe',
          average: 15,
          coefficientSum: 1,
          gradesCount: 1,
        ),
      ];

    await pumpProgress(tester, repository);

    await tester.tap(find.text('Bulletin'));
    await tester.pumpAndSettle();
    expect(find.text('Arabe — 15/20'), findsOneWidget);

    await tester.tap(find.text('Semestre 2'));
    await tester.pumpAndSettle();
    expect(find.text('Arabe — 15/20'), findsOneWidget);
    expect(find.text('Semestre 1'), findsOneWidget);
  });

  testWidgets('timetable groups slots by day', (tester) async {
    final repository = FakeStudentProgressRepository()
      ..timetable = [
        const TimetableSlot(
          dayOfWeek: 1,
          period: 1,
          subject: 'Mathématiques',
          room: 'S12',
        ),
        const TimetableSlot(
          dayOfWeek: 1,
          period: 2,
          subject: 'Français',
        ),
        const TimetableSlot(
          dayOfWeek: 3,
          period: 1,
          subject: 'Arabe',
        ),
      ];

    await pumpProgress(tester, repository);

    await tester.tap(find.text('Emploi du temps'));
    await tester.pumpAndSettle();

    expect(find.text('Lundi'), findsOneWidget);
    expect(find.text('Mercredi'), findsOneWidget);
    expect(find.text('Période 1 — Mathématiques'), findsOneWidget);
    expect(find.text('S12'), findsOneWidget);
    expect(find.text('Période 2 — Français'), findsOneWidget);
    expect(find.text('Période 1 — Arabe'), findsOneWidget);
  });

  testWidgets('timetable empty message', (tester) async {
    await pumpProgress(tester, FakeStudentProgressRepository());

    await tester.tap(find.text('Emploi du temps'));
    await tester.pumpAndSettle();

    expect(find.text('Aucun emploi du temps.'), findsOneWidget);
  });

  testWidgets('shows empty messages per tab', (tester) async {
    await pumpProgress(tester, FakeStudentProgressRepository());

    expect(find.text('Aucune absence.'), findsOneWidget);

    await tester.tap(find.text('Bulletin'));
    await tester.pumpAndSettle();
    expect(find.text('Aucune note pour ce semestre.'), findsOneWidget);
    expect(find.textContaining('Absences : 0'), findsOneWidget);
  });

  testWidgets('shows the no-current-year message on the bulletin', (
    tester,
  ) async {
    final repository = FakeStudentProgressRepository()..yearId = null;

    await pumpProgress(tester, repository);

    await tester.tap(find.text('Bulletin'));
    await tester.pumpAndSettle();

    expect(
      find.text('Aucune année scolaire en cours pour cette école.'),
      findsOneWidget,
    );
  });

  testWidgets('shows retry on error', (tester) async {
    final repository = FakeStudentProgressRepository()
      ..error = Exception('boom');

    await pumpProgress(tester, repository);

    expect(find.text('Une erreur est survenue.'), findsOneWidget);
    expect(find.text('Réessayer'), findsOneWidget);
  });

  testWidgets(
    'maternelle child shows competencies with levels instead of grades',
    (tester) async {
      final repository = FakeStudentProgressRepository()
        ..maternelleProgress = [
          const MaternelleProgressRow(
            domain: 'Langage oral',
            label: 'Comprendre une consigne',
            level: AcquisitionLevel.a,
          ),
          const MaternelleProgressRow(
            domain: 'Langage oral',
            label: 'Exprimer ses besoins',
          ),
          const MaternelleProgressRow(
            domain: 'Nombre',
            label: 'Compter les objets',
            level: AcquisitionLevel.eca,
          ),
        ];

      await pumpProgress(
        tester,
        repository,
        student: buildChild(cycle: 'maternelle', level: 'GS'),
      );

      // The grades tab is renamed for maternelle children.
      expect(find.text('Notes'), findsNothing);
      await tester.tap(find.text('Compétences'));
      await tester.pumpAndSettle();

      expect(find.text('Langage oral'), findsOneWidget);
      expect(find.text('Nombre'), findsOneWidget);
      expect(find.text('Comprendre une consigne'), findsOneWidget);
      expect(find.text('Exprimer ses besoins'), findsOneWidget);
      expect(find.text('Compter les objets'), findsOneWidget);
      expect(find.text('Acquis'), findsOneWidget);
      expect(find.text('En cours'), findsOneWidget);
      expect(find.text('Non évalué'), findsOneWidget);
    },
  );

  testWidgets(
    'maternelle bulletin shows competencies and absences, no average',
    (tester) async {
      final repository = FakeStudentProgressRepository()
        ..maternelleProgress = [
          const MaternelleProgressRow(
            domain: 'Motricité',
            label: 'Coordonner ses mouvements',
            level: AcquisitionLevel.eca,
          ),
        ]
        ..absencesSummary = const BulletinAbsences(total: 2, justified: 1);

      await pumpProgress(
        tester,
        repository,
        student: buildChild(cycle: 'maternelle'),
      );

      await tester.tap(find.text('Bulletin'));
      await tester.pumpAndSettle();

      expect(find.text('Compétences par domaine'), findsOneWidget);
      expect(find.text('Motricité'), findsOneWidget);
      expect(find.text('Coordonner ses mouvements'), findsOneWidget);
      expect(find.text('En cours'), findsOneWidget);
      expect(find.textContaining('Absences : 2'), findsOneWidget);
      expect(find.textContaining('Moyenne générale'), findsNothing);
      expect(find.textContaining('/20'), findsNothing);
    },
  );
}