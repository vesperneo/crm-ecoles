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
  FakeNotificationRepository repository,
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
        Provider<NotificationRepository>.value(value: repository),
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
}