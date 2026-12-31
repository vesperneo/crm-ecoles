import 'package:crm_ecoles_mobile/data/messaging_repository.dart';
import 'package:crm_ecoles_mobile/screens/message_thread_screen.dart';
import 'package:crm_ecoles_mobile/screens/messages_screen.dart';
import 'package:crm_ecoles_mobile/screens/new_thread_screen.dart';
import 'package:crm_ecoles_mobile/state/language_controller.dart';
import 'package:crm_ecoles_mobile/state/school_selection_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'fakes.dart';

Future<void> pumpMessages(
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
      child: MaterialApp(
        home: Directionality(
          textDirection: TextDirection.ltr,
          child: const MessagesScreen(),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('lists threads with subject, student and last activity date', (
    tester,
  ) async {
    final repository = FakeMessagingRepository()
      ..threads = [
        buildThread(
          id: 't1',
          subject: 'Suivi de lecture',
          studentName: 'Benali Lina',
        ),
        buildThread(
          id: 't2',
          subject: 'Sortie scolaire',
          studentName: 'Benali Adam',
          lastMessageAt: '2026-12-26T08:00:00Z',
        ),
      ];
    await pumpMessages(tester, repository);

    expect(find.text('Messagerie'), findsOneWidget);
    expect(find.text('Suivi de lecture'), findsOneWidget);
    expect(find.text('Benali Lina'), findsOneWidget);
    expect(find.textContaining('2026-12-27'), findsOneWidget);
    expect(find.text('Sortie scolaire'), findsOneWidget);
    expect(find.text('Benali Adam'), findsOneWidget);
    expect(find.textContaining('2026-12-26'), findsOneWidget);
    expect(find.text('Nouvelle conversation'), findsOneWidget);
  });

  testWidgets('shows unread badge and clears it after opening the thread', (
    tester,
  ) async {
    final repository = FakeMessagingRepository()
      ..threads = [
        buildThread(id: 't1'),
        buildThread(id: 't2', subject: 'Sortie scolaire'),
      ]
      ..unreadByThread = {'t1': 2}
      ..messagesByThread = {
        't1': [buildMessage(body: 'Bonjour')],
      };
    await pumpMessages(tester, repository);

    expect(find.text('2'), findsOneWidget);

    await tester.tap(find.text('Suivi de lecture'));
    await tester.pumpAndSettle();
    expect(repository.markReadCalls, ['t1']);

    await tester.tap(find.byType(BackButton));
    await tester.pumpAndSettle();
    expect(find.text('2'), findsNothing);
    expect(find.text('Suivi de lecture'), findsOneWidget);
  });

  testWidgets('lists threads without badges when unread counts fail', (
    tester,
  ) async {
    final repository = FakeMessagingRepository()
      ..threads = [buildThread(id: 't1')]
      ..unreadByThread = {'t1': 2}
      ..unreadError = Exception('boom');
    await pumpMessages(tester, repository);

    expect(find.text('Suivi de lecture'), findsOneWidget);
    expect(find.text('2'), findsNothing);
    expect(find.text('Une erreur est survenue.'), findsNothing);
  });

  testWidgets('shows the empty state', (tester) async {
    await pumpMessages(tester, FakeMessagingRepository());

    expect(find.text('Aucune conversation.'), findsOneWidget);
  });

  testWidgets('shows retry on error and reloads', (tester) async {
    final repository = FakeMessagingRepository()
      ..error = Exception('boom')
      ..threads = [buildThread(subject: 'Suivi de lecture')];
    await pumpMessages(tester, repository);

    expect(find.text('Une erreur est survenue.'), findsOneWidget);
    repository.error = null;
    await tester.tap(find.text('Réessayer'));
    await tester.pumpAndSettle();

    expect(find.text('Suivi de lecture'), findsOneWidget);
  });

  testWidgets('tapping a thread opens it with its messages', (tester) async {
    final repository = FakeMessagingRepository()
      ..threads = [buildThread(id: 't1')]
      ..messagesByThread = {
        't1': [buildMessage(body: 'Bonjour, des difficultés en lecture.')],
      };
    await pumpMessages(tester, repository);

    await tester.tap(find.text('Suivi de lecture'));
    await tester.pumpAndSettle();

    expect(find.byType(MessageThreadScreen), findsOneWidget);
    expect(find.text('Bonjour, des difficultés en lecture.'), findsOneWidget);
  });

  testWidgets('new conversation creates a thread and returns to the list', (
    tester,
  ) async {
    final repository = FakeMessagingRepository()
      ..students = [
        buildMessagingStudent(id: 's1', firstName: 'Lina', lastName: 'Benali'),
      ];
    await pumpMessages(tester, repository);
    expect(find.text('Aucune conversation.'), findsOneWidget);

    await tester.tap(find.text('Nouvelle conversation'));
    await tester.pumpAndSettle();
    expect(find.byType(NewThreadScreen), findsOneWidget);

    await tester.tap(find.byType(DropdownButtonFormField<String>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Benali Lina').last);
    await tester.pumpAndSettle();

    await tester.enterText(
      find.widgetWithText(TextField, 'Objet'),
      'Suivi de lecture',
    );
    await tester.enterText(
      find.widgetWithText(TextField, 'Message initial (optionnel)'),
      'Bonjour, point sur la lecture.',
    );
    await tester.ensureVisible(find.text('Ouvrir la conversation'));
    await tester.tap(find.text('Ouvrir la conversation'));
    await tester.pumpAndSettle();

    expect(repository.startCalls, hasLength(1));
    expect(repository.startCalls.first, {
      'schoolId': 'school-1',
      'studentId': 's1',
      'subject': 'Suivi de lecture',
      'body': 'Bonjour, point sur la lecture.',
    });
    expect(find.byType(NewThreadScreen), findsNothing);
    expect(find.text('Suivi de lecture'), findsOneWidget);
    expect(find.text('Benali Lina'), findsOneWidget);
  });
}
