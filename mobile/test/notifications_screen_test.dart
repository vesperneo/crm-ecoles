import 'package:crm_ecoles_mobile/data/messaging_repository.dart';
import 'package:crm_ecoles_mobile/data/notification_repository.dart';
import 'package:crm_ecoles_mobile/screens/notifications_screen.dart';
import 'package:crm_ecoles_mobile/state/language_controller.dart';
import 'package:crm_ecoles_mobile/state/school_selection_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'fakes.dart';

Future<void> pumpNotifications(
  WidgetTester tester,
  FakeNotificationRepository repository, {
  FakeMessagingRepository? messaging,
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
        Provider<NotificationRepository>.value(value: repository),
        Provider<MessagingRepository>.value(
          value: messaging ?? FakeMessagingRepository(),
        ),
      ],
      child: MaterialApp(
        home: Directionality(
          textDirection: TextDirection.ltr,
          child: const NotificationsScreen(),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('lists notifications with unread badge and type label', (
    tester,
  ) async {
    final repository = FakeNotificationRepository()
      ..items = [
        buildNotification(
          id: 'n1',
          type: 'bulletin_validated',
          title: 'Bulletin validé — Adam Trigger',
          createdAt: '2026-12-27T09:00:00Z',
        ),
        buildNotification(
          id: 'n2',
          type: 'announcement',
          title: 'Réunion pédagogique',
          body: 'Salle des professeurs',
          readAt: '2026-12-26T08:00:00Z',
          createdAt: '2026-12-26T08:00:00Z',
        ),
      ];

    await pumpNotifications(tester, repository);

    expect(find.text('Notifications'), findsOneWidget);
    expect(find.text('Bulletin validé — Adam Trigger'), findsOneWidget);
    // Type + date share one subtitle line.
    expect(find.textContaining('Bulletin validé ·'), findsOneWidget);
    expect(find.text('Réunion pédagogique'), findsOneWidget);
    expect(find.text('Salle des professeurs'), findsOneWidget);
    expect(find.textContaining('Annonce ·'), findsOneWidget);
    expect(find.textContaining('2026-12-27'), findsOneWidget);
    expect(find.textContaining('2026-12-26'), findsOneWidget);
    // Only the first item is unread.
    expect(find.text('Non lue'), findsOneWidget);
    expect(find.text('Tout marquer lu'), findsOneWidget);
  });

  testWidgets('shows a type label for new message notifications', (
    tester,
  ) async {
    final repository = FakeNotificationRepository()
      ..items = [
        buildNotification(
          id: 'n1',
          type: 'message_received',
          title: 'Nouveau message — A1 Lina',
          body: 'Devoir de lecture : Bonjour',
          createdAt: '2026-12-27T09:00:00Z',
        ),
      ];

    await pumpNotifications(tester, repository);

    expect(find.text('Nouveau message — A1 Lina'), findsOneWidget);
    expect(find.text('Devoir de lecture : Bonjour'), findsOneWidget);
    expect(find.textContaining('Nouveau message ·'), findsOneWidget);
  });

  testWidgets('tapping an unread notification marks it as read', (
    tester,
  ) async {
    final repository = FakeNotificationRepository()
      ..items = [
        buildNotification(id: 'n1', title: 'Bulletin validé — Adam'),
        buildNotification(
          id: 'n2',
          title: 'Déjà lue',
          readAt: '2026-12-26T08:00:00Z',
        ),
      ];

    await pumpNotifications(tester, repository);

    await tester.tap(find.text('Bulletin validé — Adam'));
    await tester.pumpAndSettle();

    expect(repository.markReadCalls, ['n1']);
    expect(find.text('Non lue'), findsNothing);
    expect(find.text('Tout marquer lu'), findsNothing);
  });

  testWidgets('tapping a read notification does nothing', (tester) async {
    final repository = FakeNotificationRepository()
      ..items = [
        buildNotification(
          id: 'n1',
          title: 'Déjà lue',
          readAt: '2026-12-26T08:00:00Z',
        ),
      ];

    await pumpNotifications(tester, repository);

    await tester.tap(find.text('Déjà lue'));
    await tester.pumpAndSettle();

    expect(repository.markReadCalls, isEmpty);
  });

  testWidgets('mark all read clears every unread badge', (tester) async {
    final repository = FakeNotificationRepository()
      ..items = [
        buildNotification(id: 'n1', title: 'Une'),
        buildNotification(id: 'n2', title: 'Deux'),
        buildNotification(
          id: 'n3',
          title: 'Trois',
          readAt: '2026-12-25T08:00:00Z',
        ),
      ];

    await pumpNotifications(tester, repository);
    expect(find.text('Non lue'), findsNWidgets(2));

    await tester.tap(find.text('Tout marquer lu'));
    await tester.pumpAndSettle();

    expect(repository.markAllCalls, 1);
    expect(find.text('Non lue'), findsNothing);
    expect(find.text('Tout marquer lu'), findsNothing);
  });

  testWidgets('empty message', (tester) async {
    await pumpNotifications(tester, FakeNotificationRepository());

    expect(find.text('Aucune notification.'), findsOneWidget);
    expect(find.text('Tout marquer lu'), findsNothing);
  });

  testWidgets('shows retry on error', (tester) async {
    final repository = FakeNotificationRepository()
      ..error = Exception('boom');

    await pumpNotifications(tester, repository);

    expect(find.text('Une erreur est survenue.'), findsOneWidget);
    expect(find.text('Réessayer'), findsOneWidget);
  });

  testWidgets(
    'tapping a message notification marks it read and opens its thread',
    (tester) async {
      final notifications = FakeNotificationRepository()
        ..items = [
          buildNotification(
            id: 'n1',
            type: 'message_received',
            title: 'Nouveau message — A1 Lina',
            body: 'Devoir de lecture : Bonjour',
            payload: {
              'thread_id': 'thread-1',
              'message_id': 'm1',
              'student_id': 'child-1',
            },
          ),
        ];
      final messaging = FakeMessagingRepository()
        ..threads = [
          buildThread(id: 'thread-1', subject: 'Devoir de lecture'),
        ]
        ..messagesByThread = {
          'thread-1': [
            buildMessage(id: 'm1', senderId: 'parent-1', body: 'Bonjour'),
          ],
        };

      await pumpNotifications(tester, notifications, messaging: messaging);
      // The thread notification advertises the conversation.
      expect(find.byIcon(Icons.chevron_right), findsOneWidget);

      await tester.tap(find.text('Nouveau message — A1 Lina'));
      await tester.pumpAndSettle();

      expect(notifications.markReadCalls, ['n1']);
      expect(messaging.getThreadCalls, ['thread-1']);
      // Thread screen: subject in the app bar, message body, thread marked read.
      expect(find.text('Devoir de lecture'), findsOneWidget);
      expect(find.text('Bonjour'), findsOneWidget);
      expect(messaging.markReadCalls, ['thread-1']);
    },
  );

  testWidgets(
    'a read message notification opens its thread without marking it read again',
    (tester) async {
      final notifications = FakeNotificationRepository()
        ..items = [
          buildNotification(
            id: 'n1',
            type: 'message_received',
            title: 'Nouveau message — A1 Lina',
            payload: {'thread_id': 'thread-1'},
            readAt: '2026-12-26T08:00:00Z',
          ),
        ];
      final messaging = FakeMessagingRepository()
        ..threads = [buildThread(id: 'thread-1', subject: 'Suivi')]
        ..messagesByThread = {
          'thread-1': [buildMessage(id: 'm1', body: 'Merci')],
        };

      await pumpNotifications(tester, notifications, messaging: messaging);
      await tester.tap(find.text('Nouveau message — A1 Lina'));
      await tester.pumpAndSettle();

      expect(notifications.markReadCalls, isEmpty);
      expect(messaging.getThreadCalls, ['thread-1']);
      expect(find.text('Suivi'), findsOneWidget);
      expect(find.text('Merci'), findsOneWidget);
    },
  );

  testWidgets(
    'message notification whose thread is not readable shows a notice and stays on the list',
    (tester) async {
      final notifications = FakeNotificationRepository()
        ..items = [
          buildNotification(
            id: 'n1',
            type: 'message_received',
            title: 'Nouveau message — A1 Lina',
            payload: {'thread_id': 'missing-thread'},
          ),
        ];
      final messaging = FakeMessagingRepository();

      await pumpNotifications(tester, notifications, messaging: messaging);
      await tester.tap(find.text('Nouveau message — A1 Lina'));
      await tester.pumpAndSettle();

      expect(notifications.markReadCalls, ['n1']);
      expect(messaging.getThreadCalls, ['missing-thread']);
      expect(find.text('Conversation introuvable.'), findsOneWidget);
      expect(find.text('Notifications'), findsOneWidget);
      expect(find.text('Nouveau message — A1 Lina'), findsOneWidget);
    },
  );

  testWidgets(
    'a thread_id on another notification type is ignored (mark read only)',
    (tester) async {
      final notifications = FakeNotificationRepository()
        ..items = [
          buildNotification(
            id: 'n1',
            type: 'announcement',
            title: 'Réunion pédagogique',
            payload: {'thread_id': 'thread-1'},
          ),
        ];
      final messaging = FakeMessagingRepository()
        ..threads = [buildThread(id: 'thread-1', subject: 'Suivi')];

      await pumpNotifications(tester, notifications, messaging: messaging);
      expect(find.byIcon(Icons.chevron_right), findsNothing);

      await tester.tap(find.text('Réunion pédagogique'));
      await tester.pumpAndSettle();

      expect(notifications.markReadCalls, ['n1']);
      expect(messaging.getThreadCalls, isEmpty);
      expect(find.text('Suivi'), findsNothing);
    },
  );

  group('NotificationItem.threadId', () {
    test('only reads a non-blank payload thread_id from message_received', () {
      expect(
        buildNotification(
          type: 'message_received',
          payload: {'thread_id': 't1'},
        ).threadId,
        't1',
      );
      expect(
        buildNotification(
          type: 'message_received',
          payload: {'thread_id': '  t1  '},
        ).threadId,
        't1',
      );
      expect(
        buildNotification(type: 'message_received').threadId,
        isNull,
      );
      expect(
        buildNotification(
          type: 'message_received',
          payload: {'thread_id': 42},
        ).threadId,
        isNull,
      );
      expect(
        buildNotification(
          type: 'message_received',
          payload: {'thread_id': '   '},
        ).threadId,
        isNull,
      );
      expect(
        buildNotification(
          type: 'announcement',
          payload: {'thread_id': 't1'},
        ).threadId,
        isNull,
      );
      // copyWith keeps the payload.
      final item = buildNotification(
        type: 'message_received',
        payload: {'thread_id': 't1'},
      ).copyWith(readAt: '2026-12-27T10:00:00Z');
      expect(item.threadId, 't1');
      expect(item.isUnread, isFalse);
    });
  });
}