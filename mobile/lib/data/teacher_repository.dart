import 'package:supabase_flutter/supabase_flutter.dart';

import 'student_progress_repository.dart' show HomeworkRow, TimetableSlot;

class TeacherClassSummary {
  const TeacherClassSummary({
    required this.id,
    required this.name,
    required this.cycle,
    required this.level,
    required this.academicYearId,
    this.yearLabel,
  });

  final String id;
  final String name;
  final String cycle;
  final String level;
  final String academicYearId;
  final String? yearLabel;
}

class EnrolledStudent {
  const EnrolledStudent({
    required this.id,
    required this.firstName,
    required this.lastName,
  });

  final String id;
  final String firstName;
  final String lastName;

  String get fullName => '$lastName $firstName';
}

class ClassGradeRow {
  const ClassGradeRow({
    required this.studentName,
    required this.subject,
    required this.value,
    required this.coefficient,
    required this.term,
  });

  final String studentName;
  final String subject;
  final num value;
  final num coefficient;
  final int term;
}

/// Maternelle acquisition level (lot 11c): non acquis / en cours / acquis.
enum AcquisitionLevel { na, eca, a }

const Map<AcquisitionLevel, String> _acquisitionLevelDbValues = {
  AcquisitionLevel.na: 'na',
  AcquisitionLevel.eca: 'eca',
  AcquisitionLevel.a: 'a',
};

String acquisitionLevelDbValue(AcquisitionLevel level) =>
    _acquisitionLevelDbValues[level]!;

AcquisitionLevel acquisitionLevelFromValue(String value) {
  switch (value) {
    case 'eca':
      return AcquisitionLevel.eca;
    case 'a':
      return AcquisitionLevel.a;
    default:
      return AcquisitionLevel.na;
  }
}

class MaternelleCompetency {
  const MaternelleCompetency({
    required this.id,
    required this.domain,
    required this.label,
  });

  final String id;
  final String domain;
  final String label;
}

enum GradeInputError {
  missingStudent,
  missingSubject,
  valueOutOfRange,
  invalidCoefficient,
  invalidTerm,
}

/// Pure form validation for grade entry; `null` means valid.
GradeInputError? validateGradeInput({
  required String? studentId,
  required String subject,
  required num? value,
  required num? coefficient,
  required int term,
}) {
  if (studentId == null || studentId.isEmpty) {
    return GradeInputError.missingStudent;
  }
  if (subject.trim().isEmpty) return GradeInputError.missingSubject;
  if (value == null || value < 0 || value > 20) {
    return GradeInputError.valueOutOfRange;
  }
  if (coefficient == null || coefficient <= 0) {
    return GradeInputError.invalidCoefficient;
  }
  if (term != 1 && term != 2) return GradeInputError.invalidTerm;
  return null;
}

/// Parses a decimal typed by the user (French UI accepts `,` or `.`).
num? parseDecimal(String input) {
  final normalized = input.trim().replaceFirst(',', '.');
  if (normalized.isEmpty) return null;
  return num.tryParse(normalized);
}

/// Write operations of the teacher workspace.
///
/// RLS enforces the rules server-side: inserts on attendance/grades/homework
/// are restricted to `direction` + `enseignant`, triggers check enrollment
/// consistency and the audit log records every write.
abstract class TeacherRepository {
  Future<List<TeacherClassSummary>> listClasses(String schoolId);

  Future<List<EnrolledStudent>> listClassStudents(
    String schoolId,
    String classId,
  );

  /// Replaces the day's attendance for the class: rows for [date] are
  /// deleted, then [statuses] (studentId → 'absent' | 'justified') inserted.
  Future<void> recordAttendance({
    required String schoolId,
    required String classId,
    required String academicYearId,
    required String date,
    required Map<String, String> statuses,
  });

  Future<void> recordGrade({
    required String schoolId,
    required String classId,
    required String academicYearId,
    required String studentId,
    required String subject,
    required num value,
    required num coefficient,
    required int term,
  });

  Future<List<ClassGradeRow>> listClassGrades(String schoolId, String classId);

  Future<void> createHomework({
    required String schoolId,
    required String classId,
    required String academicYearId,
    required String title,
    String? description,
    String? dueDate,
  });

  Future<List<HomeworkRow>> listClassHomework(
    String schoolId,
    String classId,
  );

  /// Weekly timetable of the class. RLS-scoped: an assigned teacher only
  /// reads entries of the classes they teach (lot 8b).
  Future<List<TimetableSlot>> listClassTimetable(
    String schoolId,
    String classId,
  );

  /// Active maternelle competency catalog of the school (lot 11c).
  Future<List<MaternelleCompetency>> listMaternelleCompetencies(
    String schoolId,
  );

  /// Existing maternelle assessments for a student/term (competencyId → level).
  Future<Map<String, AcquisitionLevel>> listMaternelleAssessments(
    String schoolId,
    String studentId,
    String academicYearId,
    int term,
  );

  /// Upserts maternelle assessment levels (competencyId → level).
  Future<void> setMaternelleAssessments(
    String schoolId,
    String studentId,
    String academicYearId,
    int term,
    Map<String, AcquisitionLevel> levels,
  );
}

class SupabaseTeacherRepository implements TeacherRepository {
  SupabaseTeacherRepository(this._client);

  final SupabaseClient _client;

  String? get _userId => _client.auth.currentSession?.user.id;

  static Map<String, dynamic>? _first(Object? value) {
    if (value is Map<String, dynamic>) return value;
    if (value is List) {
      if (value.isEmpty) return null;
      final first = value.first;
      return first is Map<String, dynamic> ? first : null;
    }
    return null;
  }

  @override
  Future<List<TeacherClassSummary>> listClasses(String schoolId) async {
    final rows = await _client
        .from('classes')
        .select(
          'id, name, cycle, level, academic_year_id, academic_years(label)',
        )
        .eq('school_id', schoolId)
        .order('name');

    return rows.map((row) {
      final year = _first(row['academic_years']);
      return TeacherClassSummary(
        id: row['id'] as String,
        name: (row['name'] as String?) ?? '',
        cycle: (row['cycle'] as String?) ?? '',
        level: (row['level'] as String?) ?? '',
        academicYearId: (row['academic_year_id'] as String?) ?? '',
        yearLabel: year?['label'] as String?,
      );
    }).toList();
  }

  @override
  Future<List<EnrolledStudent>> listClassStudents(
    String schoolId,
    String classId,
  ) async {
    final rows = await _client
        .from('enrollments')
        .select('students(id, first_name, last_name)')
        .eq('school_id', schoolId)
        .eq('class_id', classId);

    final students = <EnrolledStudent>[];
    for (final row in rows) {
      final student = _first(row['students']);
      if (student == null || student['id'] == null) continue;
      students.add(
        EnrolledStudent(
          id: student['id'] as String,
          firstName: (student['first_name'] as String?) ?? '',
          lastName: (student['last_name'] as String?) ?? '',
        ),
      );
    }
    students.sort(
      (a, b) =>
          '${a.lastName}${a.firstName}'.compareTo('${b.lastName}${b.firstName}'),
    );
    return students;
  }

  @override
  Future<void> recordAttendance({
    required String schoolId,
    required String classId,
    required String academicYearId,
    required String date,
    required Map<String, String> statuses,
  }) async {
    await _client
        .from('attendance')
        .delete()
        .eq('school_id', schoolId)
        .eq('class_id', classId)
        .eq('academic_date', date);

    if (statuses.isEmpty) return;

    final rows = statuses.entries
        .map(
          (entry) => {
            'school_id': schoolId,
            'student_id': entry.key,
            'class_id': classId,
            'academic_year_id': academicYearId,
            'academic_date': date,
            'status': entry.value,
            'recorded_by': _userId,
          },
        )
        .toList();

    await _client.from('attendance').insert(rows);
  }

  @override
  Future<void> recordGrade({
    required String schoolId,
    required String classId,
    required String academicYearId,
    required String studentId,
    required String subject,
    required num value,
    required num coefficient,
    required int term,
  }) async {
    await _client.from('grades').insert({
      'school_id': schoolId,
      'class_id': classId,
      'academic_year_id': academicYearId,
      'student_id': studentId,
      'subject': subject.trim(),
      'value': value,
      'coefficient': coefficient,
      'term': term,
      'recorded_by': _userId,
    });
  }

  @override
  Future<List<ClassGradeRow>> listClassGrades(
    String schoolId,
    String classId,
  ) async {
    final rows = await _client
        .from('grades')
        .select(
          'subject, value, coefficient, term, students(first_name, last_name)',
        )
        .eq('school_id', schoolId)
        .eq('class_id', classId)
        .order('created_at', ascending: false)
        .limit(20);

    return rows.map((row) {
      final student = _first(row['students']);
      final studentName = student == null
          ? ''
          : '${(student['last_name'] as String?) ?? ''} '
              '${(student['first_name'] as String?) ?? ''}'.trim();
      return ClassGradeRow(
        studentName: studentName,
        subject: (row['subject'] as String?) ?? '',
        value: (row['value'] as num?) ?? 0,
        coefficient: (row['coefficient'] as num?) ?? 1,
        term: (row['term'] as num?)?.toInt() ?? 1,
      );
    }).toList();
  }

  @override
  Future<void> createHomework({
    required String schoolId,
    required String classId,
    required String academicYearId,
    required String title,
    String? description,
    String? dueDate,
  }) async {
    final trimmedTitle = title.trim();
    final trimmedDescription = description?.trim();
    final trimmedDueDate = dueDate?.trim();

    await _client.from('homework').insert({
      'school_id': schoolId,
      'class_id': classId,
      'academic_year_id': academicYearId,
      'title': trimmedTitle,
      'description':
          (trimmedDescription == null || trimmedDescription.isEmpty)
              ? null
              : trimmedDescription,
      'due_date':
          (trimmedDueDate == null || trimmedDueDate.isEmpty)
              ? null
              : trimmedDueDate,
      'created_by': _userId,
    });
  }

  @override
  Future<List<HomeworkRow>> listClassHomework(
    String schoolId,
    String classId,
  ) async {
    final rows = await _client
        .from('homework')
        .select('id, title, description, due_date')
        .eq('school_id', schoolId)
        .eq('class_id', classId)
        .order('due_date', ascending: false);

    return rows
        .map(
          (row) => HomeworkRow(
            id: row['id'] as String,
            title: (row['title'] as String?) ?? '',
            description: row['description'] as String?,
            dueDate: row['due_date'] as String?,
          ),
        )
        .toList();
  }

  @override
  Future<List<TimetableSlot>> listClassTimetable(
    String schoolId,
    String classId,
  ) async {
    final rows = await _client
        .from('timetable_entries')
        .select('day_of_week, period, subject, room')
        .eq('school_id', schoolId)
        .eq('class_id', classId)
        .order('day_of_week')
        .order('period');

    return rows
        .map(
          (row) => TimetableSlot(
            dayOfWeek: (row['day_of_week'] as num?)?.toInt() ?? 0,
            period: (row['period'] as num?)?.toInt() ?? 0,
            subject: (row['subject'] as String?) ?? '',
            room: row['room'] as String?,
          ),
        )
        .toList();
  }

  @override
  Future<List<MaternelleCompetency>> listMaternelleCompetencies(
    String schoolId,
  ) async {
    final rows = await _client
        .from('maternelle_competencies')
        .select('id, domain, label')
        .eq('school_id', schoolId)
        .eq('is_active', true)
        .order('domain')
        .order('position');

    return rows
        .map(
          (row) => MaternelleCompetency(
            id: row['id'] as String,
            domain: (row['domain'] as String?) ?? '',
            label: (row['label'] as String?) ?? '',
          ),
        )
        .toList();
  }

  @override
  Future<Map<String, AcquisitionLevel>> listMaternelleAssessments(
    String schoolId,
    String studentId,
    String academicYearId,
    int term,
  ) async {
    final rows = await _client
        .from('maternelle_assessments')
        .select('competency_id, level')
        .eq('school_id', schoolId)
        .eq('student_id', studentId)
        .eq('academic_year_id', academicYearId)
        .eq('term', term);

    final map = <String, AcquisitionLevel>{};
    for (final row in rows) {
      final competencyId = row['competency_id'] as String?;
      final level = row['level'] as String?;
      if (competencyId != null && level != null) {
        map[competencyId] = acquisitionLevelFromValue(level);
      }
    }
    return map;
  }

  @override
  Future<void> setMaternelleAssessments(
    String schoolId,
    String studentId,
    String academicYearId,
    int term,
    Map<String, AcquisitionLevel> levels,
  ) async {
    if (levels.isEmpty) return;
    final userId = _userId;
    final now = DateTime.now().toUtc().toIso8601String();
    final rows = levels.entries
        .map(
          (entry) => <String, Object?>{
            'school_id': schoolId,
            'student_id': studentId,
            'academic_year_id': academicYearId,
            'term': term,
            'competency_id': entry.key,
            'level': acquisitionLevelDbValue(entry.value),
            'noted_by': userId,
            'noted_at': now,
          },
        )
        .toList();

    await _client.from('maternelle_assessments').upsert(
      rows,
      onConflict: 'student_id,academic_year_id,term,competency_id',
    );
  }
}