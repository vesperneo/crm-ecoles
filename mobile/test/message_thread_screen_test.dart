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
  FakeMessagingRepository repository, {
  AttachmentPicker? pickAttachments,
  AttachmentOpener? openAttachmentUrl,
  AttachmentImageBuilder? buildAttachmentImage,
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
          child: MessageThreadScreen(
            thread: buildThread(id: 't1'),
            pickAttachments: pickAttachments,
            openAttachmentUrl: openAttachmentUrl,
            buildAttachmentImage: buildAttachmentImage,
          ),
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

  testWidgets('shows attachments under their message and opens the signed URL', (
    tester,
  ) async {
    final repository = FakeMessagingRepository()
      ..messagesByThread = {
        't1': [buildMessage(id: 'm1', senderId: 'teacher-1', body: 'Carnet')],
      }
      ..attachmentsByThread = {
        't1': [
          buildAttachment(
            id: 'a1',
            messageId: 'm1',
            fileName: 'carnet.pdf',
            sizeBytes: 120000,
            url: 'https://example.test/signed/carnet.pdf',
          ),
          buildAttachment(
            id: 'a2',
            messageId: 'other-message',
            fileName: 'autre.png',
          ),
        ],
      };
    final opened = <String>[];

    await pumpThread(
      tester,
      repository,
      openAttachmentUrl: (url) async {
        opened.add(url.toString());
        return true;
      },
    );

    expect(find.text('carnet.pdf (120 Ko)'), findsOneWidget);
    expect(find.textContaining('autre.png'), findsNothing);
    expect(repository.listAttachmentsCalls, 1);

    await tester.tap(find.text('carnet.pdf (120 Ko)'));
    await tester.pumpAndSettle();
    expect(opened, ['https://example.test/signed/carnet.pdf']);
  });

  testWidgets('failed opening or missing URL shows a snackbar', (tester) async {
    final repository = FakeMessagingRepository()
      ..messagesByThread = {
        't1': [buildMessage(id: 'm1', senderId: 'teacher-1', body: 'Carnet')],
      }
      ..attachmentsByThread = {
        't1': [
          buildAttachment(id: 'a1', messageId: 'm1', fileName: 'carnet.pdf'),
        ],
      };

    await pumpThread(
      tester,
      repository,
      openAttachmentUrl: (url) async => false,
    );

    await tester.tap(find.text('carnet.pdf (120 Ko)'));
    await tester.pumpAndSettle();
    expect(find.text("Impossible d'ouvrir la pièce jointe."), findsOneWidget);
  });

  testWidgets('attaches a picked file, shows the chip, sends it and renders it', (
    tester,
  ) async {
    final repository = FakeMessagingRepository()
      ..messagesByThread = {
        't1': [buildMessage(id: 'm1', senderId: 'teacher-1', body: 'Bonjour')],
      };

    await pumpThread(
      tester,
      repository,
      pickAttachments: () async => [
        buildAttachmentUpload(fileName: 'photo.png', sizeBytes: 4),
      ],
    );

    await tester.tap(find.byTooltip('Joindre'));
    await tester.pumpAndSettle();
    // Pending chip appears in the composer.
    expect(find.text('photo.png (4 o)'), findsOneWidget);

    await tester.enterText(find.byType(TextField), 'Voici la photo');
    await tester.tap(find.text('Envoyer'));
    await tester.pumpAndSettle();

    expect(repository.sentAttachments, hasLength(1));
    expect(repository.sentAttachments.first, hasLength(1));
    expect(repository.sentAttachments.first.first.fileName, 'photo.png');
    expect(repository.sentAttachments.first.first.mimeType, 'image/png');
    expect(find.text('photo.png (4 o)'), findsOneWidget);
    // The pending chip was cleared.
    expect(find.byType(InputChip), findsNothing);
    // Reloaded attachments are reflected.
    expect(repository.listAttachmentsCalls, 2);
  });

  testWidgets('rejects unsupported or excessive picked files without sending', (
    tester,
  ) async {
    final repository = FakeMessagingRepository();
    var picked = [buildAttachmentUpload(fileName: 'notes.txt', mimeType: 'text/plain')];

    await pumpThread(tester, repository, pickAttachments: () async => picked);

    await tester.tap(find.byTooltip('Joindre'));
    await tester.pumpAndSettle();
    expect(
      find.text('Format non pris en charge (PDF, PNG, JPEG, WEBP).'),
      findsOneWidget,
    );
    expect(find.byType(InputChip), findsNothing);

    // Too many files (4 > 3).
    picked = [
      for (var i = 0; i < 4; i += 1)
        buildAttachmentUpload(fileName: 'photo$i.png'),
    ];
    await tester.tap(find.byTooltip('Joindre'));
    await tester.pumpAndSettle();
    expect(find.text('3 pièces jointes au maximum.'), findsOneWidget);
    expect(find.byType(InputChip), findsNothing);

    // Oversized file (> 5 MB).
    picked = [
      buildAttachmentUpload(fileName: 'grand.png', sizeBytes: 5000001),
    ];
    await tester.tap(find.byTooltip('Joindre'));
    await tester.pumpAndSettle();
    expect(
      find.text('Pièce jointe trop volumineuse (5 Mo max).'),
      findsOneWidget,
    );
    expect(find.byType(InputChip), findsNothing);
  });

  testWidgets('a pending attachment can be removed before sending', (
    tester,
  ) async {
    final repository = FakeMessagingRepository();
    await pumpThread(
      tester,
      repository,
      pickAttachments: () async => [buildAttachmentUpload()],
    );

    await tester.tap(find.byTooltip('Joindre'));
    await tester.pumpAndSettle();
    expect(find.byType(InputChip), findsOneWidget);

    await tester.tap(find.byIcon(Icons.close));
    await tester.pumpAndSettle();
    expect(find.byType(InputChip), findsNothing);

    await tester.enterText(find.byType(TextField), 'Sans pièce');
    await tester.tap(find.text('Envoyer'));
    await tester.pumpAndSettle();
    expect(repository.sentAttachments, [
      <AttachmentUpload>[],
    ]);
  });

  testWidgets('image attachments render an inline thumbnail and open on tap', (
    tester,
  ) async {
    final repository = FakeMessagingRepository()
      ..messagesByThread = {
        't1': [
          buildMessage(id: 'm1', senderId: 'teacher-1', body: 'Photo'),
          buildMessage(id: 'm2', senderId: 'teacher-1', body: 'Bulletin'),
        ],
      }
      ..attachmentsByThread = {
        't1': [
          buildAttachment(
            id: 'a1',
            messageId: 'm1',
            fileName: 'photo.png',
            mimeType: 'image/png',
            sizeBytes: 120000,
            url: 'https://example.test/signed/photo.png',
          ),
          buildAttachment(
            id: 'a2',
            messageId: 'm2',
            fileName: 'bulletin.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 240000,
            url: 'https://example.test/signed/bulletin.pdf',
          ),
        ],
      };
    final builtUrls = <String>[];
    final opened = <String>[];

    await pumpThread(
      tester,
      repository,
      buildAttachmentImage: (context, url) {
        builtUrls.add(url);
        return SizedBox(key: ValueKey('thumb:$url'), width: 80, height: 60);
      },
      openAttachmentUrl: (url) async {
        opened.add(url.toString());
        return true;
      },
    );

    // Only the image goes through the thumbnail builder; the PDF stays a chip.
    expect(builtUrls, ['https://example.test/signed/photo.png']);
    expect(
      find.byKey(const ValueKey('thumb:https://example.test/signed/photo.png')),
      findsOneWidget,
    );
    expect(find.text('photo.png (120 Ko)'), findsOneWidget);
    expect(find.text('bulletin.pdf (240 Ko)'), findsOneWidget);

    await tester.tap(find.text('photo.png (120 Ko)'));
    await tester.pumpAndSettle();
    expect(opened, ['https://example.test/signed/photo.png']);
  });

  testWidgets('image attachment without signed URL falls back to a file chip', (
    tester,
  ) async {
    final repository = FakeMessagingRepository()
      ..messagesByThread = {
        't1': [buildMessage(id: 'm1', senderId: 'teacher-1', body: 'Photo')],
      }
      ..attachmentsByThread = {
        't1': [
          buildAttachment(
            id: 'a1',
            messageId: 'm1',
            fileName: 'photo.png',
            mimeType: 'image/png',
            sizeBytes: 4000,
            url: null,
          ),
        ],
      };
    var builderCalls = 0;

    await pumpThread(
      tester,
      repository,
      buildAttachmentImage: (context, url) {
        builderCalls += 1;
        return const SizedBox.shrink();
      },
    );

    expect(builderCalls, 0);
    expect(find.text('photo.png (4 Ko)'), findsOneWidget);
  });

  group('attachment validation helpers', () {
    test('sanitizes names and validates count, type, emptiness and size', () {
      expect(sanitizeAttachmentName('..\\..\\dossier\\Bulletin.pdf'), 'Bulletin.pdf');
      expect(sanitizeAttachmentName('  photo.png  '), 'photo.png');
      expect(sanitizeAttachmentName('../../'), '');
      expect(formatAttachmentSize(512), '512 o');
      expect(formatAttachmentSize(120000), '120 Ko');
      expect(formatAttachmentSize(2500000), '2.5 Mo');

      // Lot 28: only allowed image types are shown inline.
      expect(isImageAttachment('image/png'), isTrue);
      expect(isImageAttachment('image/jpeg'), isTrue);
      expect(isImageAttachment(' IMAGE/WEBP '), isTrue);
      expect(isImageAttachment('application/pdf'), isFalse);
      expect(isImageAttachment('image/gif'), isFalse);
      expect(isImageAttachment(''), isFalse);

      expect(validateAttachmentUploads(const []), isNull);
      expect(
        validateAttachmentUploads([buildAttachmentUpload(fileName: 'a.pdf', mimeType: 'application/pdf')]),
        isNull,
      );
      expect(
        validateAttachmentUploads([
          for (var i = 0; i < 4; i += 1) buildAttachmentUpload(),
        ]),
        AttachmentInputError.tooMany,
      );
      expect(
        validateAttachmentUploads([
          buildAttachmentUpload(fileName: 'x.html', mimeType: 'text/html'),
        ]),
        AttachmentInputError.invalidType,
      );
      expect(
        validateAttachmentUploads([
          buildAttachmentUpload(fileName: '   ', mimeType: 'image/png'),
        ]),
        AttachmentInputError.emptyFile,
      );
      expect(
        validateAttachmentUploads([buildAttachmentUpload(sizeBytes: 0)]),
        AttachmentInputError.emptyFile,
      );
      expect(
        validateAttachmentUploads([
          buildAttachmentUpload(sizeBytes: messageAttachmentMaxSize + 1),
        ]),
        AttachmentInputError.tooLarge,
      );
    });
  });
}
