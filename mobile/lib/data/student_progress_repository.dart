import 'package:supabase_flutter/supabase_flutter.dart';

/// Maternelle acquisition level (lot 11a): non acquis / en cours / acquis.
/// Shared by the teacher assessment workspace and the parent progress view;
/// `teacher_repository` re-exports it for compatibility.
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

class ChildSummary {
  const ChildSummary({
    required this.id,
    required this.firstName,
    required this.lastName,
    required this.level,
    required this.cycle,
  });

  final String id;
  final String firstName;
  final String lastName;
  final String level;

  /// `students.cycle` — `maternelle` children are assessed by competency
  /// levels, not /20 grades (lot 11d).
  final String cycle;

  String get fullName => '$lastName $firstName';

  bool get isMaternelle => cycle == 'maternelle';
}

/// One maternelle competency with the child's assessed level for a year/term
/// (lot 11d). [level] is null when the competency has not been assessed yet.
class MaternelleProgressRow {
  const MaternelleProgressRow({
    required this.domain,
    required this.label,
    this.level,
  });

  final String domain;
  final String label;
  final AcquisitionLevel? level;
}

class AbsenceRow {
  const AbsenceRow({
    required this.date,
    required this.status,
    this.notes,
  });

  final String date;
  final String status;
  final String? notes;
}

class GradeRow {
  const GradeRow({
    required this.subject,
    required this.value,
    required this.coefficient,
    required this.term,
  });

  final String subject;
  final num value;
  final num coefficient;
  final int term;
}

class HomeworkRow {
  const HomeworkRow({
    required this.id,
    required this.title,
    this.description,
    this.dueDate,
    this.className,
  });

  final String id;
  final String title;
  final String? description;
  final String? dueDate;
  final String? className;
}

class BulletinSubject {
  const BulletinSubject({
    required this.subject,
    required this.average,
    required this.coefficientSum,
    required this.gradesCount,
  });

  final String subject;
  final num average;
  final num coefficientSum;
  final int gradesCount;
}

class BulletinAbsences {
  const BulletinAbsences({required this.total, required this.justified});

  final int total;
  final int justified;
}

/// One weekly timetable slot (day 1=Monday … 6=Saturday).
class TimetableSlot {
  const TimetableSlot({
    required this.dayOfWeek,
    required this.period,
    required this.subject,
    this.room,
  });

  final int dayOfWeek;
  final int period;
  final String subject;
  final String? room;
}

/// Weighted overall average from per-subject summaries.
/// Returns `null` when there is no grade at all.
double? overallAverage(List<BulletinSubject> subjects) {
  var weighted = 0.0;
  var coefficientTotal = 0.0;
  for (final subject in subjects) {
    weighted += subject.average * subject.coefficientSum;
    coefficientTotal += subject.coefficientSum;
  }
  if (coefficientTotal <= 0) return null;
  return (weighted / coefficientTotal * 100).roundToDouble() / 100;
}

/// Formats a grade for display: `12` not `12.00`, `12.5` not `12.50`.
String formatNote(num value) {
  if (value == value.round()) return value.toInt().toString();
  return value.toString();
}

/// Read-only school tracking data for parents and students.
///
/// Every query is protected by RLS: a parent only retrieves rows for their
/// own children (`is_parent_of` / `is_parent_of_class`), a student only
/// their own rows (`is_student_self` / `is_student_in_class`).
abstract class StudentProgressRepository {
  /// Children of the signed-in parent in [schoolId].
  Future<List<ChildSummary>> listChildren(String schoolId);

  /// The student record of the signed-in user ([userId]) in [schoolId],
  /// for the `eleve` role. `null` when the account has no student file.
  Future<ChildSummary?> findSelf(String schoolId, String userId);

  Future<List<AbsenceRow>> listAbsences(String studentId);

  Future<List<GradeRow>> listGrades(String studentId);

  /// Homework of the classes the student belongs to (RLS-filtered).
  Future<List<HomeworkRow>> listHomework(String schoolId);

  /// The school's current academic year, `null` when none is flagged.
  Future<String?> currentYearId(String schoolId);

  Future<List<BulletinSubject>> bulletinSubjects(
    String studentId,
    String yearId,
    int term,
  );

  Future<BulletinAbsences> bulletinAbsences(String studentId, String yearId);

  /// Weekly timetable of the student's current class. RLS-filtered: a parent
  /// only sees their child's class, a student only their own.
  Future<List<TimetableSlot>> listStudentTimetable(
    String studentId,
    String schoolId,
  );

  /// Maternelle competencies (active catalog, lot 11d) with the child's
  /// assessed level for [yearId]/[term], in catalog order (domain, position).
  /// Competencies without an assessment carry a null level. RLS-filtered:
  /// a parent only reads their own child's assessments.
  Future<List<MaternelleProgressRow>> listMaternelleProgress(
    String schoolId,
    String studentId,
    String yearId,
    int term,
  );
}

class SupabaseStudentProgressRepository implements StudentProgressRepository {
  SupabaseStudentProgressRepository(this._client);

  final SupabaseClient _client;

  static Map<String, dynamic>? _first(Object? value) {
    if (value is Map<String, dynamic>) return value;
    if (value is List) {
      if (value.isEmpty) return null;
      final first = value.first;
      return first is Map<String, dynamic> ? first : null;
    }
    return null;
  }

  static ChildSummary _childFrom(Map<String, dynamic> row) {
    return ChildSummary(
      id: row['id'] as String,
      firstName: (row['first_name'] as String?) ?? '',
      lastName: (row['last_name'] as String?) ?? '',
      level: (row['level'] as String?) ?? '',
      cycle: (row['cycle'] as String?) ?? '',
    );
  }

  @override
  Future<List<ChildSummary>> listChildren(String schoolId) async {
    final rows = await _client
        .from('student_guardians')
        .select('students(id, first_name, last_name, level, cycle)')
        .eq('school_id', schoolId);

    final children = <ChildSummary>[];
    for (final row in rows) {
      final student = _first(row['students']);
      if (student == null || student['id'] == null) continue;
      children.add(_childFrom(student));
    }
    children.sort(
      (a, b) => '${a.lastName}${a.firstName}'.compareTo(
        '${b.lastName}${b.firstName}',
      ),
    );
    return children;
  }

  @override
  Future<ChildSummary?> findSelf(String schoolId, String userId) async {
    final rows = await _client
        .from('students')
        .select('id, first_name, last_name, level, cycle')
        .eq('school_id', schoolId)
        .eq('user_id', userId)
        .limit(1);
    if (rows.isEmpty) return null;
    return _childFrom(rows.first);
  }

  @override
  Future<List<AbsenceRow>> listAbsences(String studentId) async {
    final rows = await _client
        .from('attendance')
        .select('academic_date, status, notes')
        .eq('student_id', studentId)
        .order('academic_date', ascending: false)
        .limit(100);

    return rows
        .map(
          (row) => AbsenceRow(
            date: (row['academic_date'] as String?) ?? '',
            status: (row['status'] as String?) ?? '',
            notes: row['notes'] as String?,
          ),
        )
        .toList();
  }

  @override
  Future<List<GradeRow>> listGrades(String studentId) async {
    final rows = await _client
        .from('grades')
        .select('subject, value, coefficient, term')
        .eq('student_id', studentId)
        .order('term', ascending: false)
        .order('subject');

    return rows
        .map(
          (row) => GradeRow(
            subject: (row['subject'] as String?) ?? '',
            value: (row['value'] as num?) ?? 0,
            coefficient: (row['coefficient'] as num?) ?? 1,
            term: (row['term'] as num?)?.toInt() ?? 1,
          ),
        )
        .toList();
  }

  @override
  Future<List<HomeworkRow>> listHomework(String schoolId) async {
    final rows = await _client
        .from('homework')
        .select('id, title, description, due_date, classes(name)')
        .eq('school_id', schoolId)
        .order('due_date', ascending: false);

    return rows.map((row) {
      final classes = _first(row['classes']);
      return HomeworkRow(
        id: row['id'] as String,
        title: (row['title'] as String?) ?? '',
        description: row['description'] as String?,
        dueDate: row['due_date'] as String?,
        className: classes?['name'] as String?,
      );
    }).toList();
  }

  @override
  Future<String?> currentYearId(String schoolId) async {
    final rows = await _client
        .from('academic_years')
        .select('id')
        .eq('school_id', schoolId)
        .eq('is_current', true)
        .limit(1);
    if (rows.isEmpty) return null;
    return rows.first['id'] as String?;
  }

  @override
  Future<List<BulletinSubject>> bulletinSubjects(
    String studentId,
    String yearId,
    int term,
  ) async {
    final result = await _client.rpc('bulletin_subjects', params: {
      'p_student': studentId,
      'p_year': yearId,
      'p_term': term,
    });

    final rows = (result as List? ?? const [])
        .whereType<Map<String, dynamic>>()
        .toList();

    return rows
        .map(
          (row) => BulletinSubject(
            subject: (row['subject'] as String?) ?? '',
            average: (row['average'] as num?) ?? 0,
            coefficientSum: (row['coefficient_sum'] as num?) ?? 0,
            gradesCount: (row['grades_count'] as num?)?.toInt() ?? 0,
          ),
        )
        .toList();
  }

  @override
  Future<BulletinAbsences> bulletinAbsences(
    String studentId,
    String yearId,
  ) async {
    final result = await _client.rpc('bulletin_absences', params: {
      'p_student': studentId,
      'p_year': yearId,
    });

    final rows = (result as List? ?? const [])
        .whereType<Map<String, dynamic>>()
        .toList();
    if (rows.isEmpty) {
      return const BulletinAbsences(total: 0, justified: 0);
    }
    final row = rows.first;
    return BulletinAbsences(
      total: (row['total'] as num?)?.toInt() ?? 0,
      justified: (row['justified'] as num?)?.toInt() ?? 0,
    );
  }

  @override
  Future<List<TimetableSlot>> listStudentTimetable(
    String studentId,
    String schoolId,
  ) async {
    final yearId = await currentYearId(schoolId);

    final enrollmentQuery = _client
        .from('enrollments')
        .select('class_id')
        .eq('student_id', studentId)
        .eq('school_id', schoolId);
    final enrollments = await (yearId == null
        ? enrollmentQuery
        : enrollmentQuery.eq('academic_year_id', yearId));

    final classIds = <String>[];
    for (final row in enrollments) {
      final classId = row['class_id'] as String?;
      if (classId != null) classIds.add(classId);
    }
    if (classIds.isEmpty) return const [];

    final rows = await _client
        .from('timetable_entries')
        .select('day_of_week, period, subject, room')
        .eq('school_id', schoolId)
        .inFilter('class_id', classIds)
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
  Future<List<MaternelleProgressRow>> listMaternelleProgress(
    String schoolId,
    String studentId,
    String yearId,
    int term,
  ) async {
    final competencyRows = await _client
        .from('maternelle_competencies')
        .select('id, domain, label')
        .eq('school_id', schoolId)
        .eq('is_active', true)
        .order('domain')
        .order('position');

    final assessmentRows = await _client
        .from('maternelle_assessments')
        .select('competency_id, level')
        .eq('school_id', schoolId)
        .eq('student_id', studentId)
        .eq('academic_year_id', yearId)
        .eq('term', term);

    final levels = <String, AcquisitionLevel>{};
    for (final row in assessmentRows) {
      final competencyId = row['competency_id'] as String?;
      final level = row['level'] as String?;
      if (competencyId != null && level != null) {
        levels[competencyId] = acquisitionLevelFromValue(level);
      }
    }

    return competencyRows
        .map(
          (row) => MaternelleProgressRow(
            domain: (row['domain'] as String?) ?? '',
            label: (row['label'] as String?) ?? '',
            level: levels[row['id'] as String?],
          ),
        )
        .toList();
  }
}