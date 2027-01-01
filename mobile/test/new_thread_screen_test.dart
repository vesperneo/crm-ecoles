import 'package:crm_ecoles_mobile/data/messaging_repository.dart';
import 'package:crm_ecoles_mobile/screens/message_thread_screen.dart';
import 'package:crm_ecoles_mobile/screens/new_thread_screen.dart';
import 'package:crm_ecoles_mobile/state/language_controller.dart';
import 'package:crm_ecoles_mobile/state/school_selection_controller.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import 'fakes.dart';

Future<void> pumpNewThread(
  WidgetTester tester,
  FakeMessagingRepository repository, {
  AttachmentPicker? pickAttachments,
}) async {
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
          child: NewThreadScreen(pickAttachments: pickAttachments),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> fillThreadForm(
  WidgetTester tester, {
  required String subject,
  String? body,
}) async {
  await tester.tap(find.byType(DropdownButtonFormField<String>));
  await tester.pumpAndSettle();
  await tester.tap(find.text('Benali Lina').last);
  await tester.pumpAndSettle();
  await tester.enterText(find.widgetWithText(TextField, 'Objet'), subject);
  if (body != null) {
    await tester.enterText(
      find.widgetWithText(TextField, 'Message initial (optionnel)'),
      body,
    );
  }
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

  testWidgets('attaches files to the opening message and sends them', (
    tester,
  ) async {
    final repository = FakeMessagingRepository()
      ..students = [
        buildMessagingStudent(id: 's1', firstName: 'Lina', lastName: 'Benali'),
      ];
    await pumpNewThread(
      tester,
      repository,
      pickAttachments: () async => [
        buildAttachmentUpload(
          fileName: 'carnet.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 2000,
        ),
      ],
    );

    await fillThreadForm(tester, subject: 'Rentrée', body: 'Voici le carnet.');
    await tester.ensureVisible(find.text('Joindre'));
    await tester.tap(find.text('Joindre'));
    await tester.pumpAndSettle();
    expect(find.byType(InputChip), findsOneWidget);

    await tester.ensureVisible(find.text('Ouvrir la conversation'));
    await tester.tap(find.text('Ouvrir la conversation'));
    await tester.pumpAndSettle();

    expect(repository.startCalls, hasLength(1));
    expect(repository.startAttachments, hasLength(1));
    expect(repository.startAttachments.first, hasLength(1));
    expect(repository.startAttachments.first.first.fileName, 'carnet.pdf');
    expect(repository.startAttachments.first.first.mimeType, 'application/pdf');
  });

  testWidgets('attachment without a text body is rejected', (tester) async {
    final repository = FakeMessagingRepository()
      ..students = [
        buildMessagingStudent(id: 's1', firstName: 'Lina', lastName: 'Benali'),
      ];
    await pumpNewThread(
      tester,
      repository,
      pickAttachments: () async => [buildAttachmentUpload()],
    );

    await fillThreadForm(tester, subject: 'Rentrée');
    await tester.ensureVisible(find.text('Joindre'));
    await tester.tap(find.text('Joindre'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Ouvrir la conversation'));
    await tester.tap(find.text('Ouvrir la conversation'));
    await tester.pumpAndSettle();

    expect(
      find.text('Ajoutez un message texte avec vos pièces jointes.'),
      findsOneWidget,
    );
    expect(repository.startCalls, isEmpty);
  });

  testWidgets('rejects an unsupported picked file and allows removing a chip', (
    tester,
  ) async {
    final repository = FakeMessagingRepository()
      ..students = [
        buildMessagingStudent(id: 's1', firstName: 'Lina', lastName: 'Benali'),
      ];
    var picked = [
      buildAttachmentUpload(fileName: 'notes.txt', mimeType: 'text/plain'),
    ];
    await pumpNewThread(
      tester,
      repository,
      pickAttachments: () async => picked,
    );

    await tester.ensureVisible(find.text('Joindre'));
    await tester.tap(find.text('Joindre'));
    await tester.pumpAndSettle();
    expect(
      find.text('Format non pris en charge (PDF, PNG, JPEG, WEBP).'),
      findsOneWidget,
    );
    expect(find.byType(InputChip), findsNothing);

    picked = [buildAttachmentUpload(fileName: 'photo.png')];
    await tester.ensureVisible(find.text('Joindre'));
    await tester.tap(find.text('Joindre'));
    await tester.pumpAndSettle();
    expect(find.byType(InputChip), findsOneWidget);

    await tester.tap(find.byIcon(Icons.close));
    await tester.pumpAndSettle();
    expect(find.byType(InputChip), findsNothing);
  });
}
