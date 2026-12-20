import 'package:crm_ecoles_mobile/data/teacher_repository.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('validateGradeInput', () {
    test('accepts a valid grade', () {
      expect(
        validateGradeInput(
          studentId: 's1',
          subject: 'Mathématiques',
          value: 14.5,
          coefficient: 2,
          term: 1,
        ),
        isNull,
      );
    });

    test('accepts boundary values 0 and 20', () {
      expect(
        validateGradeInput(
          studentId: 's1',
          subject: 'Sport',
          value: 0,
          coefficient: 1,
          term: 2,
        ),
        isNull,
      );
      expect(
        validateGradeInput(
          studentId: 's1',
          subject: 'Sport',
          value: 20,
          coefficient: 1,
          term: 2,
        ),
        isNull,
      );
    });

    test('requires a student and a subject', () {
      expect(
        validateGradeInput(
          studentId: null,
          subject: 'Mathématiques',
          value: 10,
          coefficient: 1,
          term: 1,
        ),
        GradeInputError.missingStudent,
      );
      expect(
        validateGradeInput(
          studentId: 's1',
          subject: '   ',
          value: 10,
          coefficient: 1,
          term: 1,
        ),
        GradeInputError.missingSubject,
      );
    });

    test('rejects out-of-range values', () {
      for (final value in [null, -1, 21, 20.5]) {
        expect(
          validateGradeInput(
            studentId: 's1',
            subject: 'Mathématiques',
            value: value,
            coefficient: 1,
            term: 1,
          ),
          GradeInputError.valueOutOfRange,
        );
      }
    });

    test('rejects invalid coefficients and terms', () {
      expect(
        validateGradeInput(
          studentId: 's1',
          subject: 'Mathématiques',
          value: 10,
          coefficient: 0,
          term: 1,
        ),
        GradeInputError.invalidCoefficient,
      );
      expect(
        validateGradeInput(
          studentId: 's1',
          subject: 'Mathématiques',
          value: 10,
          coefficient: 1,
          term: 3,
        ),
        GradeInputError.invalidTerm,
      );
    });
  });

  group('parseDecimal', () {
    test('parses dots and commas', () {
      expect(parseDecimal('12.5'), 12.5);
      expect(parseDecimal('12,5'), 12.5);
      expect(parseDecimal(' 7 '), 7);
      expect(parseDecimal('0'), 0);
    });

    test('returns null for empty or invalid input', () {
      expect(parseDecimal(''), isNull);
      expect(parseDecimal('   '), isNull);
      expect(parseDecimal('abc'), isNull);
      expect(parseDecimal('1.2.3'), isNull);
    });
  });
}