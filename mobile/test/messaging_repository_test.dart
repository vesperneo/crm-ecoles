import 'package:crm_ecoles_mobile/data/messaging_repository.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('validateThreadInput', () {
    test('accepts a student, a subject and an optional body', () {
      expect(
        validateThreadInput(studentId: 's1', subject: 'Suivi'),
        isNull,
      );
      expect(
        validateThreadInput(
          studentId: 's1',
          subject: ' Suivi ',
          body: ' Bonjour ',
        ),
        isNull,
      );
    });

    test('requires a text body when attachments are selected', () {
      expect(
        validateThreadInput(
          studentId: 's1',
          subject: 'Suivi',
          body: '   ',
          hasAttachments: true,
        ),
        ThreadInputError.attachmentsNeedBody,
      );
      expect(
        validateThreadInput(
          studentId: 's1',
          subject: 'Suivi',
          body: '',
          hasAttachments: true,
        ),
        ThreadInputError.attachmentsNeedBody,
      );
      expect(
        validateThreadInput(
          studentId: 's1',
          subject: 'Suivi',
          body: 'Bonjour',
          hasAttachments: true,
        ),
        isNull,
      );
      // Sans pièce jointe, le corps reste optionnel.
      expect(
        validateThreadInput(studentId: 's1', subject: 'Suivi', body: '  '),
        isNull,
      );
    });

    test('requires a student', () {
      expect(
        validateThreadInput(studentId: null, subject: 'Suivi'),
        ThreadInputError.missingStudent,
      );
      expect(
        validateThreadInput(studentId: '  ', subject: 'Suivi'),
        ThreadInputError.missingStudent,
      );
    });

    test('requires a non-blank subject up to 200 chars', () {
      expect(
        validateThreadInput(studentId: 's1', subject: '   '),
        ThreadInputError.missingSubject,
      );
      expect(
        validateThreadInput(studentId: 's1', subject: 'x' * 200),
        isNull,
      );
      expect(
        validateThreadInput(studentId: 's1', subject: 'x' * 201),
        ThreadInputError.subjectTooLong,
      );
      // Surrounding spaces do not count towards the limit.
      expect(
        validateThreadInput(studentId: 's1', subject: ' ${'x' * 200} '),
        isNull,
      );
    });

    test('limits the optional opening message to 2000 chars', () {
      expect(
        validateThreadInput(
          studentId: 's1',
          subject: 'ok',
          body: 'x' * 2000,
        ),
        isNull,
      );
      expect(
        validateThreadInput(
          studentId: 's1',
          subject: 'ok',
          body: 'x' * 2001,
        ),
        ThreadInputError.bodyTooLong,
      );
    });
  });

  group('validateMessageInput', () {
    test('rejects an empty or blank body', () {
      expect(validateMessageInput(''), MessageInputError.emptyBody);
      expect(validateMessageInput('   '), MessageInputError.emptyBody);
    });

    test('accepts a non-empty body up to 2000 chars', () {
      expect(validateMessageInput('Bonjour'), isNull);
      expect(validateMessageInput('x' * 2000), isNull);
      expect(validateMessageInput('x' * 2001), MessageInputError.bodyTooLong);
    });
  });

  test('MessagingStudent.fullName puts the last name first, like the web', () {
    const student = MessagingStudent(
      id: 's1',
      firstName: 'Lina',
      lastName: 'Benali',
    );
    expect(student.fullName, 'Benali Lina');
  });
}
