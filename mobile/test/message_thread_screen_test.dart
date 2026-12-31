import 'package:crm_ecoles_mobile/data/messaging_repository.dart';
import 'package:crm_ecoles_mobile/screens/message_thread_screen.dart';
import 'package:crm_ecoles_mobile/state/language_controller.dart';
import 'package:crm_ecoles_mobile/state/school_selection_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'fakes.dart';

Future<void> pumpThread(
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
          child: MessageThreadScreen(thread: buildThread(id: 't1')),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('shows messages with labels: parent name, staff role, own, unknown', (
    tester,
  ) async {
    final repository = FakeMessagingRepository()
      ..currentUserId = 'user-1'
      ..messagesByThread = {
        't1': [
          buildMessage(
            id: 'm1',
            senderId: 'parent-1',
            body: 'Bonjour, des difficultés en lecture.',
            createdAt: '2026-12-26T09:00:00Z',
          ),
          buildMessage(
            id: 'm2',
            senderId: 'teacher-1',
            body: 'Merci, je vais adapter.',
            createdAt: '2026-12-26T10:30:00Z',
          ),
          buildMessage(
            id: 'm3',
            senderId: 'user-1',
            body: 'Très bien, merci.',
            createdAt: '2026-12-27T08:00:00Z',
          ),
          buildMessage(
            id: 'm4',
            senderId: 'unknown-1',
            body: 'Message sans libellé.',
            createdAt: '2026-12-27T09:00:00Z',
          ),
        ],
      }
      ..labelsByThread = {
        't1': {
          'parent-1': buildSenderLabel(
            userId: 'parent-1',
            role: 'parent',
            fullName: 'Nadia Alami',
          ),
          'teacher-1': buildSenderLabel(
            userId: 'teacher-1',
            role: 'enseignant',
          ),
        },
      };

    await pumpThread(tester, repository);

    expect(find.text('Suivi de lecture'), findsOneWidget);
    expect(find.text('Nadia Alami'), findsOneWidget);
    expect(find.text('Enseignant'), findsOneWidget);
    expect(find.text('Vous'), findsOneWidget);
    expect(find.text('Participant'), findsOneWidget);
    expect(find.text('Bonjour, des difficultés en lecture.'), findsOneWidget);
    expect(find.text('Très bien, merci.'), findsOneWidget);
    expect(find.textContaining('2026-12-26 10:30'), findsOneWidget);
    expect(repository.markReadCalls, ['t1']);
  });

  testWidgets('marks the thread read in the background, even if the receipt fails', (
    tester,
  ) async {
    final repository = FakeMessagingRepository()
      ..markReadError = Exception('boom')
      ..messagesByThread = {
        't1': [buildMessage(id: 'm1', senderId: 'teacher-1', body: 'Bonjour')],
      };
    await pumpThread(tester, repository);

    expect(repository.markReadCalls, isEmpty);
    expect(find.text('Bonjour'), findsOneWidget);
    expect(find.text('Une erreur est survenue.'), findsNothing);
  });

  testWidgets('reply sends the trimmed body and shows the message as "Vous"', (
    tester,
  ) async {
    final repository = FakeMessagingRepository()
      ..messagesByThread = {
        't1': [buildMessage(id: 'm1', senderId: 'teacher-1', body: 'Bonjour')],
      };
    await pumpThread(tester, repository);

    await tester.enterText(find.byType(TextField), '  Merci beaucoup  ');
    await tester.tap(find.text('Envoyer'));
    await tester.pumpAndSettle();

    expect(repository.sendCalls, [
      {'schoolId': 'school-1', 'threadId': 't1', 'body': 'Merci beaucoup'},
    ]);
    expect(repository.markReadCalls, ['t1', 't1']);
    expect(find.text('Merci beaucoup'), findsOneWidget);
    expect(find.text('Vous'), findsOneWidget);
  });

  testWidgets('rejects an empty reply without sending', (tester) async {
    final repository = FakeMessagingRepository()
      ..messagesByThread = {
        't1': [buildMessage(id: 'm1', senderId: 'teacher-1', body: 'Bonjour')],
      };
    await pumpThread(tester, repository);

    await tester.enterText(find.byType(TextField), '   ');
    await tester.tap(find.text('Envoyer'));
    await tester.pumpAndSettle();

    expect(repository.sendCalls, isEmpty);
    expect(find.text('Le message ne peut pas être vide.'), findsOneWidget);
  });

  testWidgets('shows an error when sending fails', (tester) async {
    final repository = FakeMessagingRepository()
      ..messagesByThread = {
        't1': [buildMessage(id: 'm1', senderId: 'teacher-1', body: 'Bonjour')],
      };
    await pumpThread(tester, repository);
    repository.error = Exception('boom');

    await tester.enterText(find.byType(TextField), 'Merci');
    await tester.tap(find.text('Envoyer'));
    await tester.pumpAndSettle();

    expect(find.text('Une erreur est survenue.'), findsOneWidget);
  });

  testWidgets('shows retry on load error then the empty thread message', (
    tester,
  ) async {
    final repository = FakeMessagingRepository()..error = Exception('boom');
    await pumpThread(tester, repository);

    expect(find.text('Une erreur est survenue.'), findsOneWidget);
    repository.error = null;
    await tester.tap(find.text('Réessayer'));
    await tester.pumpAndSettle();

    expect(find.text('Aucun message dans cette conversation.'), findsOneWidget);
  });
}
