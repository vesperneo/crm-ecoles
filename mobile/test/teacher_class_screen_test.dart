import 'package:crm_ecoles_mobile/data/student_progress_repository.dart'
    show HomeworkRow, TimetableSlot;
import 'package:crm_ecoles_mobile/data/teacher_repository.dart';
import 'package:crm_ecoles_mobile/screens/date_field.dart';
import 'package:crm_ecoles_mobile/screens/teacher_class_screen.dart';
import 'package:crm_ecoles_mobile/state/language_controller.dart';
import 'package:crm_ecoles_mobile/state/school_selection_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'fakes.dart';

Future<FakeTeacherRepository> pumpTeacherClass(
  WidgetTester tester, {
  FakeTeacherRepository? repository,
}) async {
  final repo =
      repository ??
      FakeTeacherRepository()
        ..students = [
          buildEnrolledStudent(id: 's1', firstName: 'Lina', lastName: 'Benali'),
          buildEnrolledStudent(id: 's2', firstName: 'Adam', lastName: 'Benali'),
        ];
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
          child: TeacherClassScreen(item: buildClass()),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return repo;
}

Future<void> pickToday(WidgetTester tester) async {
  await tester.tap(find.byType(DateField));
  await tester.pumpAndSettle();
  await tester.tap(find.text('OK'));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('absences tab lists students and requires a date', (
    tester,
  ) async {
    final repository = await pumpTeacherClass(tester);

    expect(find.text('Absences'), findsOneWidget);
    expect(find.text('Benali Lina'), findsOneWidget);
    expect(find.text('Benali Adam'), findsOneWidget);

    await tester.tap(find.text('Enregistrer les absences'));
    await tester.pump();

    expect(find.text('Choisissez une date.'), findsOneWidget);
    expect(repository.attendanceCalls, isEmpty);
  });

  testWidgets('records attendance for the marked students', (tester) async {
    final repository = await pumpTeacherClass(tester);

    await tester.tap(find.text('Absent').first);
    await tester.pump();
    await tester.tap(find.text('Justifié').last);
    await tester.pump();

    await pickToday(tester);

    await tester.tap(find.text('Enregistrer les absences'));
    await tester.pumpAndSettle();

    expect(repository.attendanceCalls, hasLength(1));
    expect(repository.attendanceCalls.first, {
      's1': 'absent',
      's2': 'justified',
    });
    expect(repository.attendanceDate, isNotNull);
    expect(find.text('Absences enregistrées.'), findsOneWidget);
  });

  testWidgets('grades tab validates and records a grade', (tester) async {
    final repository = await pumpTeacherClass(tester);

    await tester.tap(find.text('Notes'));
    await tester.pumpAndSettle();

    expect(find.text('Matière'), findsOneWidget);
    expect(find.text('Note / 20'), findsOneWidget);

    await tester.tap(find.text('Enregistrer la note'));
    await tester.pump();
    expect(find.text('Ce champ est obligatoire.'), findsOneWidget);

    // Select the student in the dropdown.
    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Benali Lina').last);
    await tester.pumpAndSettle();

    await tester.enterText(
      find.widgetWithText(TextField, 'Matière'),
      'Mathématiques',
    );
    await tester.enterText(
      find.widgetWithText(TextField, 'Note / 20'),
      '25',
    );
    await tester.tap(find.text('Enregistrer la note'));
    await tester.pump();
    expect(find.text('Note entre 0 et 20.'), findsOneWidget);

    await tester.enterText(
      find.widgetWithText(TextField, 'Note / 20'),
      '14,5',
    );
    await tester.tap(find.text('Enregistrer la note'));
    await tester.pumpAndSettle();

    expect(repository.gradeCalls, hasLength(1));
    expect(repository.gradeCalls.first, {
      'studentId': 's1',
      'subject': 'Mathématiques',
      'value': 14.5,
      'coefficient': 1,
      'term': 1,
    });
    expect(find.text('Note enregistrée.'), findsOneWidget);
  });

  testWidgets('grades tab shows recent grades', (tester) async {
    final repository = FakeTeacherRepository()
      ..students = [buildEnrolledStudent()]
      ..grades = [
        const ClassGradeRow(
          studentName: 'Benali Lina',
          subject: 'Français',
          value: 16,
          coefficient: 2,
          term: 1,
        ),
      ];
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
            child: TeacherClassScreen(item: buildClass()),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Notes'));
    await tester.pumpAndSettle();

    expect(find.text('Notes récentes'), findsOneWidget);
    expect(
      find.textContaining('Benali Lina — Français — 16/20'),
      findsOneWidget,
    );
  });

  testWidgets('homework tab validates the title and creates', (tester) async {
    final repository = FakeTeacherRepository()
      ..students = [buildEnrolledStudent()];

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider.value(value: LanguageController()),
          ChangeNotifierProvider.value(
            value: SchoolSelectionController()..select(buildSchool()),
          ),
          Provider<TeacherRepository>.value(value: repository),
        ],
        child: MaterialApp(
          home: Directionality(
            textDirection: TextDirection.ltr,
            child: TeacherClassScreen(item: buildClass()),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Devoirs'));
    await tester.pumpAndSettle();

    expect(find.text('Nouveau devoir'), findsOneWidget);
    expect(find.text('Aucun devoir.'), findsOneWidget);

    await tester.tap(find.text('Créer le devoir'));
    await tester.pump();
    expect(find.text('Ce champ est obligatoire.'), findsOneWidget);

    await tester.enterText(
      find.widgetWithText(TextField, 'Titre'),
      'Exercices p.12',
    );
    await tester.enterText(
      find.widgetWithText(TextField, 'Description'),
      'Faire les exercices 1 à 5',
    );
    await tester.tap(find.text('Créer le devoir'));
    await tester.pumpAndSettle();

    expect(repository.homeworkCalls, hasLength(1));
    expect(repository.homeworkCalls.first['title'], 'Exercices p.12');
    expect(find.text('Devoir créé.'), findsOneWidget);
  });

  testWidgets('homework tab lists existing homework', (tester) async {
    final repository = FakeTeacherRepository()
      ..students = [buildEnrolledStudent()]
      ..homework = [
        const HomeworkRow(
          id: 'h1',
          title: 'Dictée',
          dueDate: '2026-10-10',
          description: 'Page 3',
        ),
      ];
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
            child: TeacherClassScreen(item: buildClass()),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.text('Devoirs'));
    await tester.pumpAndSettle();

    expect(find.text('Dictée'), findsOneWidget);
    expect(find.textContaining('2026-10-10'), findsOneWidget);
    expect(find.text('Page 3'), findsOneWidget);
  });

  testWidgets('timetable tab groups slots by day', (tester) async {
    final repository = FakeTeacherRepository()
      ..students = [buildEnrolledStudent()]
      ..timetable = [
        const TimetableSlot(
          dayOfWeek: 1,
          period: 1,
          subject: 'Mathématiques',
          room: 'S12',
        ),
        const TimetableSlot(dayOfWeek: 1, period: 2, subject: 'Français'),
        const TimetableSlot(dayOfWeek: 3, period: 1, subject: 'Arabe'),
      ];
    await pumpTeacherClass(tester, repository: repository);

    await tester.tap(find.text('Emploi du temps'));
    await tester.pumpAndSettle();

    expect(find.text('Lundi'), findsOneWidget);
    expect(find.text('Mercredi'), findsOneWidget);
    expect(find.text('Période 1 — Mathématiques'), findsOneWidget);
    expect(find.text('S12'), findsOneWidget);
    expect(find.text('Période 2 — Français'), findsOneWidget);
    expect(find.text('Période 1 — Arabe'), findsOneWidget);
  });

  testWidgets('timetable tab shows empty message', (tester) async {
    await pumpTeacherClass(tester);

    await tester.tap(find.text('Emploi du temps'));
    await tester.pumpAndSettle();

    expect(find.text('Aucun emploi du temps.'), findsOneWidget);
  });

  testWidgets('shows retry when students fail to load', (tester) async {
    final repository = FakeTeacherRepository()..error = Exception('boom');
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
            child: TeacherClassScreen(item: buildClass()),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Une erreur est survenue.'), findsOneWidget);
    expect(find.text('Réessayer'), findsOneWidget);
  });
}