import 'package:crm_ecoles_mobile/data/messaging_repository.dart';
import 'package:crm_ecoles_mobile/screens/new_thread_screen.dart';
import 'package:crm_ecoles_mobile/state/language_controller.dart';
import 'package:crm_ecoles_mobile/state/school_selection_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'fakes.dart';

Future<void> pumpNewThread(
  WidgetTester tester,
  FakeMessagingRepository repository,
) async {
  final language = LanguageController();
  final selection = SchoolSelectionController()
    ..select(buildSchool(roles: const ['parent']));
  addTearDown(language.dispose);
  addTearDown(selection.dispose);

  await tester.pumpWidget(
    MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: language),
        ChangeNotifierProvider.value(value: selection),
        Provider<MessagingRepository>.value(value: repository),
      ],
      child: const MaterialApp(
        home: Directionality(
          textDirection: TextDirection.ltr,
          child: NewThreadScreen(),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('requires a student then a subject before creating', (
    tester,
  ) async {
    final repository = FakeMessagingRepository()
      ..students = [
        buildMessagingStudent(id: 's1', firstName: 'Lina', lastName: 'Benali'),
      ];
    await pumpNewThread(tester, repository);

    expect(find.byType(DropdownButtonFormField<String>), findsOneWidget);
    expect(find.text('Sélectionner…'), findsOneWidget);
    await tester.ensureVisible(find.text('Ouvrir la conversation'));
    await tester.tap(find.text('Ouvrir la conversation'));
    await tester.pumpAndSettle();
    expect(find.text('Choisissez un élève.'), findsOneWidget);
    expect(repository.startCalls, isEmpty);

    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Benali Lina').last);
    await tester.pumpAndSettle();

    await tester.ensureVisible(find.text('Ouvrir la conversation'));
    await tester.tap(find.text('Ouvrir la conversation'));
    await tester.pumpAndSettle();
    expect(find.text("L'objet est obligatoire."), findsOneWidget);
    expect(repository.startCalls, isEmpty);
  });

  testWidgets('shows the empty state without messageable students', (
    tester,
  ) async {
    await pumpNewThread(tester, FakeMessagingRepository());

    expect(find.text('Aucun élève à contacter.'), findsOneWidget);
    expect(find.text('Ouvrir la conversation'), findsNothing);
  });

  testWidgets('shows retry on load error and reloads', (tester) async {
    final repository = FakeMessagingRepository()
      ..error = Exception('boom')
      ..students = [buildMessagingStudent()];
    await pumpNewThread(tester, repository);

    expect(find.text('Une erreur est survenue.'), findsOneWidget);
    repository.error = null;
    await tester.tap(find.text('Réessayer'));
    await tester.pumpAndSettle();

    expect(find.byType(DropdownButtonFormField<String>), findsOneWidget);
    expect(find.text('Sélectionner…'), findsOneWidget);
  });

  testWidgets('shows a generic error when creation fails', (tester) async {
    final repository = FakeMessagingRepository()
      ..students = [
        buildMessagingStudent(id: 's1', firstName: 'Lina', lastName: 'Benali'),
      ];
    await pumpNewThread(tester, repository);

    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Benali Lina').last);
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextField, 'Objet'),
      'Suivi de lecture',
    );
    repository.error = Exception('boom');

    await tester.ensureVisible(find.text('Ouvrir la conversation'));
    await tester.tap(find.text('Ouvrir la conversation'));
    await tester.pumpAndSettle();

    expect(find.text('Une erreur est survenue.'), findsOneWidget);
    expect(find.byType(NewThreadScreen), findsOneWidget);
  });
}
