import 'package:crm_ecoles_mobile/data/student_progress_repository.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('overallAverage', () {
    test('returns null without grades', () {
      expect(overallAverage([]), isNull);
    });

    test('computes the weighted average', () {
      final average = overallAverage([
        const BulletinSubject(
          subject: 'Français',
          average: 16,
          coefficientSum: 2,
          gradesCount: 1,
        ),
        const BulletinSubject(
          subject: 'Mathématiques',
          average: 12,
          coefficientSum: 2,
          gradesCount: 2,
        ),
      ]);
      expect(average, 14);
    });

    test('rounds to two decimals', () {
      final average = overallAverage([
        const BulletinSubject(
          subject: 'Anglais',
          average: 13.333,
          coefficientSum: 3,
          gradesCount: 3,
        ),
      ]);
      expect(average, 13.33);
    });

    test('ignores subjects without coefficient', () {
      final average = overallAverage([
        const BulletinSubject(
          subject: 'Français',
          average: 10,
          coefficientSum: 0,
          gradesCount: 1,
        ),
      ]);
      expect(average, isNull);
    });
  });

  group('formatNote', () {
    test('formats whole numbers without decimals', () {
      expect(formatNote(12), '12');
      expect(formatNote(12.0), '12');
      expect(formatNote(0), '0');
    });

    test('keeps meaningful decimals', () {
      expect(formatNote(12.5), '12.5');
      expect(formatNote(12.25), '12.25');
    });
  });
}