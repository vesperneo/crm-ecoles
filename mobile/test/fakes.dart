import 'dart:async';
import 'dart:typed_data';

import 'package:crm_ecoles_mobile/data/auth_service.dart';
import 'package:crm_ecoles_mobile/data/messaging_repository.dart';
import 'package:crm_ecoles_mobile/data/notification_repository.dart';
import 'package:crm_ecoles_mobile/data/school_repository.dart';
import 'package:crm_ecoles_mobile/data/student_progress_repository.dart';
import 'package:crm_ecoles_mobile/data/teacher_repository.dart';

class FakeAuthService implements AuthService {
  FakeAuthService({this._session});

  AppSession? _session;
  final _controller = StreamController<AppSession?>.broadcast();

  String? signInEmail;
  String? signInPassword;
  Object? signInError;
  int signOutCalls = 0;

  @override
  AppSession? get currentSession => _session;

  @override
  Stream<AppSession?> sessions() => _controller.stream;

  @override
  Future<void> signIn(String email, String password) async {
    signInEmail = email;
    signInPassword = password;
    if (signInError != null) throw signInError!;
    _session = AppSession(userId: 'user-1', email: email);
    _controller.add(_session);
  }

  @override
  Future<void> signOut() async {
    signOutCalls += 1;
    _session = null;
    _controller.add(null);
  }

  void emit(AppSession? session) {
    _session = session;
    _controller.add(session);
  }

  void dispose() => _controller.close();
}

class FakeSchoolRepository implements SchoolRepository {
  FakeSchoolRepository(this._schools);

  List<SchoolSummary> _schools;
  Object? error;

  @override
  Future<List<SchoolSummary>> listMySchools(String userId) async {
    if (error != null) throw error!;
    return _schools;
  }

  set schools(List<SchoolSummary> values) => _schools = values;
}

SchoolSummary buildSchool({
  String id = 'school-1',
  String name = 'Groupe Scolaire Test',
  List<String> roles = const ['direction'],
  String? primaryColor,
  String? logoUrl,
}) {
  return SchoolSummary(
    id: id,
    name: name,
    roles: roles,
    primaryColor: primaryColor,
    logoUrl: logoUrl,
  );
}

ChildSummary buildChild({
  String id = 'child-1',
  String firstName = 'Lina',
  String lastName = 'Benali',
  String level = '4AP',
  String cycle = 'primaire',
}) {
  return ChildSummary(
    id: id,
    firstName: firstName,
    lastName: lastName,
    level: level,
    cycle: cycle,
  );
}

class FakeStudentProgressRepository implements StudentProgressRepository {
  List<ChildSummary> children = [];
  ChildSummary? self;
  List<AbsenceRow> absences = [];
  List<GradeRow> grades = [];
  List<HomeworkRow> homework = [];
  String? yearId = 'year-1';
  List<BulletinSubject> subjects = [];
  BulletinAbsences absencesSummary =
      const BulletinAbsences(total: 0, justified: 0);
  List<TimetableSlot> timetable = [];
  List<MaternelleProgressRow> maternelleProgress = [];
  Object? error;

  @override
  Future<List<ChildSummary>> listChildren(String schoolId) async {
    if (error != null) throw error!;
    return children;
  }

  @override
  Future<ChildSummary?> findSelf(String schoolId, String userId) async {
    if (error != null) throw error!;
    return self;
  }

  @override
  Future<List<AbsenceRow>> listAbsences(String studentId) async {
    if (error != null) throw error!;
    return absences;
  }

  @override
  Future<List<GradeRow>> listGrades(String studentId) async {
    if (error != null) throw error!;
    return grades;
  }

  @override
  Future<List<HomeworkRow>> listHomework(String schoolId) async {
    if (error != null) throw error!;
    return homework;
  }

  @override
  Future<String?> currentYearId(String schoolId) async {
    if (error != null) throw error!;
    return yearId;
  }

  @override
  Future<List<BulletinSubject>> bulletinSubjects(
    String studentId,
    String yearId,
    int term,
  ) async {
    if (error != null) throw error!;
    return subjects;
  }

  @override
  Future<BulletinAbsences> bulletinAbsences(
    String studentId,
    String yearId,
  ) async {
    if (error != null) throw error!;
    return absencesSummary;
  }

  @override
  Future<List<TimetableSlot>> listStudentTimetable(
    String studentId,
    String schoolId,
  ) async {
    if (error != null) throw error!;
    return timetable;
  }

  @override
  Future<List<MaternelleProgressRow>> listMaternelleProgress(
    String schoolId,
    String studentId,
    String yearId,
    int term,
  ) async {
    if (error != null) throw error!;
    return maternelleProgress;
  }
}

NotificationItem buildNotification({
  String id = 'n1',
  String type = 'announcement',
  String title = 'Réunion pédagogique',
  String? body,
  Map<String, dynamic> payload = const {},
  String? readAt,
  String createdAt = '2026-12-27T09:00:00Z',
}) {
  return NotificationItem(
    id: id,
    type: type,
    title: title,
    body: body,
    payload: payload,
    readAt: readAt,
    createdAt: createdAt,
  );
}

/// Fake notification repository: [items] are mutated in place to simulate
/// the server-side `read_at` update; calls are traced for assertions.
class FakeNotificationRepository implements NotificationRepository {
  List<NotificationItem> items = [];
  Object? error;

  final List<String> markReadCalls = [];
  int markAllCalls = 0;

  @override
  Future<List<NotificationItem>> listNotifications(String schoolId) async {
    if (error != null) throw error!;
    return items;
  }

  @override
  Future<void> markRead(String schoolId, String notificationId) async {
    if (error != null) throw error!;
    markReadCalls.add(notificationId);
    items = [
      for (final item in items)
        if (item.id == notificationId)
          item.copyWith(readAt: '2026-12-27T10:00:00Z')
        else
          item,
    ];
  }

  @override
  Future<void> markAllRead(String schoolId) async {
    if (error != null) throw error!;
    markAllCalls += 1;
    items = [
      for (final item in items)
        item.isUnread ? item.copyWith(readAt: '2026-12-27T10:00:00Z') : item,
    ];
  }
}

MessageThread buildThread({
  String id = 'thread-1',
  String studentId = 'child-1',
  String studentName = 'Benali Lina',
  String subject = 'Suivi de lecture',
  String lastMessageAt = '2026-12-27T09:00:00Z',
}) {
  return MessageThread(
    id: id,
    studentId: studentId,
    studentName: studentName,
    subject: subject,
    lastMessageAt: lastMessageAt,
  );
}

MessageItem buildMessage({
  String id = 'm1',
  String? senderId = 'parent-1',
  String body = 'Bonjour',
  String createdAt = '2026-12-27T09:00:00Z',
}) {
  return MessageItem(
    id: id,
    senderId: senderId,
    body: body,
    createdAt: createdAt,
  );
}

MessagingStudent buildMessagingStudent({
  String id = 'child-1',
  String firstName = 'Lina',
  String lastName = 'Benali',
}) {
  return MessagingStudent(id: id, firstName: firstName, lastName: lastName);
}

SenderLabel buildSenderLabel({
  required String userId,
  String? role,
  String? fullName,
}) {
  return SenderLabel(userId: userId, role: role, fullName: fullName);
}

MessageAttachment buildAttachment({
  String id = 'a1',
  String messageId = 'm1',
  String fileName = 'carnet.pdf',
  String mimeType = 'application/pdf',
  int sizeBytes = 120000,
  String? url = 'https://example.test/signed/carnet.pdf',
}) {
  return MessageAttachment(
    id: id,
    messageId: messageId,
    fileName: fileName,
    mimeType: mimeType,
    sizeBytes: sizeBytes,
    url: url,
  );
}

AttachmentUpload buildAttachmentUpload({
  String fileName = 'photo.png',
  String mimeType = 'image/png',
  int sizeBytes = 4,
}) {
  return AttachmentUpload(
    fileName: fileName,
    mimeType: mimeType,
    bytes: Uint8List.fromList(List<int>.filled(sizeBytes, 1)),
  );
}

/// Fake messaging repository: state is kept in memory to simulate the
/// server-side inserts; calls are traced for assertions.
class FakeMessagingRepository implements MessagingRepository {
  List<MessageThread> threads = [];
  List<MessagingStudent> students = [];
  Map<String, List<MessageItem>> messagesByThread = {};
  Map<String, List<MessageAttachment>> attachmentsByThread = {};
  Map<String, Map<String, SenderLabel>> labelsByThread = {};
  Map<String, int> unreadByThread = {};
  Object? error;
  Object? unreadError;
  Object? markReadError;

  @override
  String? currentUserId = 'user-1';

  int listThreadsCalls = 0;
  int listAttachmentsCalls = 0;
  final List<String> getThreadCalls = [];
  final List<String> markReadCalls = [];
  final List<Map<String, String?>> startCalls = [];
  final List<List<AttachmentUpload>> startAttachments = [];
  final List<Map<String, String>> sendCalls = [];
  final List<List<AttachmentUpload>> sentAttachments = [];
  int _nextId = 1;

  @override
  Future<List<MessageThread>> listThreads(String schoolId) async {
    if (error != null) throw error!;
    listThreadsCalls += 1;
    return threads;
  }

  @override
  Future<MessageThread?> getThread(String threadId) async {
    if (error != null) throw error!;
    getThreadCalls.add(threadId);
    for (final thread in threads) {
      if (thread.id == threadId) return thread;
    }
    return null;
  }

  @override
  Future<Map<String, int>> unreadCounts(String schoolId) async {
    if (error != null) throw error!;
    if (unreadError != null) throw unreadError!;
    return Map.of(unreadByThread);
  }

  @override
  Future<void> markThreadRead(String threadId) async {
    if (error != null) throw error!;
    if (markReadError != null) throw markReadError!;
    markReadCalls.add(threadId);
    unreadByThread.remove(threadId);
  }

  @override
  Future<List<MessagingStudent>> listMessageableStudents({
    required String schoolId,
    required List<String> roles,
  }) async {
    if (error != null) throw error!;
    return students;
  }

  @override
  Future<List<MessageItem>> listMessages(String threadId) async {
    if (error != null) throw error!;
    return messagesByThread[threadId] ?? const [];
  }

  @override
  Future<List<MessageAttachment>> listAttachments(String threadId) async {
    if (error != null) throw error!;
    listAttachmentsCalls += 1;
    return attachmentsByThread[threadId] ?? const [];
  }

  @override
  Future<Map<String, SenderLabel>> senderLabels(String threadId) async {
    if (error != null) throw error!;
    return labelsByThread[threadId] ?? const {};
  }

  @override
  Future<String> startThread({
    required String schoolId,
    required String studentId,
    required String subject,
    String? body,
    List<AttachmentUpload> attachments = const [],
  }) async {
    if (error != null) throw error!;
    startCalls.add({
      'schoolId': schoolId,
      'studentId': studentId,
      'subject': subject,
      'body': body,
    });
    startAttachments.add(List.of(attachments));
    final id = 'thread-${_nextId++}';
    var studentName = '';
    for (final student in students) {
      if (student.id == studentId) {
        studentName = student.fullName;
        break;
      }
    }
    final trimmedBody = (body ?? '').trim();
    final messages = <MessageItem>[];
    if (trimmedBody.isNotEmpty) {
      final messageId = 'message-${_nextId++}';
      messages.add(
        MessageItem(
          id: messageId,
          senderId: currentUserId,
          body: trimmedBody,
          createdAt: '2026-12-31T10:00:00Z',
        ),
      );
      if (attachments.isNotEmpty) {
        attachmentsByThread[id] = [
          for (final entry in attachments.asMap().entries)
            MessageAttachment(
              id: 'attachment-$messageId-${entry.key}',
              messageId: messageId,
              fileName: entry.value.fileName,
              mimeType: entry.value.mimeType,
              sizeBytes: entry.value.bytes.length,
              url: 'https://example.test/signed/${entry.key}',
            ),
        ];
      }
    }
    messagesByThread[id] = messages;
    threads = [
      MessageThread(
        id: id,
        studentId: studentId,
        studentName: studentName,
        subject: subject,
        lastMessageAt: '2026-12-31T10:00:00Z',
      ),
      ...threads,
    ];
    return id;
  }

  @override
  Future<void> sendMessage({
    required String schoolId,
    required String threadId,
    required String body,
    List<AttachmentUpload> attachments = const [],
  }) async {
    if (error != null) throw error!;
    sendCalls.add({
      'schoolId': schoolId,
      'threadId': threadId,
      'body': body,
    });
    sentAttachments.add(List.of(attachments));
    final messageId = 'message-${_nextId++}';
    final messages = messagesByThread[threadId] ?? const <MessageItem>[];
    messagesByThread[threadId] = [
      ...messages,
      MessageItem(
        id: messageId,
        senderId: currentUserId,
        body: body,
        createdAt: '2026-12-31T10:00:00Z',
      ),
    ];
    if (attachments.isNotEmpty) {
      final stored = attachments.asMap().entries.map((entry) {
        final upload = entry.value;
        return MessageAttachment(
          id: 'attachment-$messageId-${entry.key}',
          messageId: messageId,
          fileName: upload.fileName,
          mimeType: upload.mimeType,
          sizeBytes: upload.bytes.length,
          url: 'https://example.test/signed/${entry.key}',
        );
      }).toList();
      attachmentsByThread[threadId] = [
        ...(attachmentsByThread[threadId] ?? const []),
        ...stored,
      ];
    }
  }
}

TeacherClassSummary buildClass({
  String id = 'class-1',
  String name = '4AP A',
  String cycle = 'primaire',
  String level = '4AP',
  String academicYearId = 'year-1',
}) {
  return TeacherClassSummary(
    id: id,
    name: name,
    cycle: cycle,
    level: level,
    academicYearId: academicYearId,
    yearLabel: '2026-2027',
  );
}

EnrolledStudent buildEnrolledStudent({
  String id = 's1',
  String firstName = 'Lina',
  String lastName = 'Benali',
}) {
  return EnrolledStudent(id: id, firstName: firstName, lastName: lastName);
}

class FakeTeacherRepository implements TeacherRepository {
  List<TeacherClassSummary> classes = [];
  List<EnrolledStudent> students = [];
  List<ClassGradeRow> grades = [];
  List<HomeworkRow> homework = [];
  List<TimetableSlot> timetable = [];
  List<MaternelleCompetency> competencies = [];
  Map<String, AcquisitionLevel> assessments = {};
  Object? error;

  final List<Map<String, String>> attendanceCalls = [];
  String? attendanceDate;
  final List<Map<String, Object?>> gradeCalls = [];
  final List<Map<String, Object?>> homeworkCalls = [];
  final List<Map<String, Object?>> assessmentCalls = [];

  @override
  Future<List<TeacherClassSummary>> listClasses(String schoolId) async {
    if (error != null) throw error!;
    return classes;
  }

  @override
  Future<List<EnrolledStudent>> listClassStudents(
    String schoolId,
    String classId,
  ) async {
    if (error != null) throw error!;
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
    if (error != null) throw error!;
    attendanceCalls.add(Map.of(statuses));
    attendanceDate = date;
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
    if (error != null) throw error!;
    gradeCalls.add({
      'studentId': studentId,
      'subject': subject,
      'value': value,
      'coefficient': coefficient,
      'term': term,
    });
  }

  @override
  Future<List<ClassGradeRow>> listClassGrades(
    String schoolId,
    String classId,
  ) async {
    if (error != null) throw error!;
    return grades;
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
    if (error != null) throw error!;
    homeworkCalls.add({
      'title': title,
      'description': description,
      'dueDate': dueDate,
    });
  }

  @override
  Future<List<HomeworkRow>> listClassHomework(
    String schoolId,
    String classId,
  ) async {
    if (error != null) throw error!;
    return homework;
  }

  @override
  Future<List<TimetableSlot>> listClassTimetable(
    String schoolId,
    String classId,
  ) async {
    if (error != null) throw error!;
    return timetable;
  }

  @override
  Future<List<MaternelleCompetency>> listMaternelleCompetencies(
    String schoolId,
  ) async {
    if (error != null) throw error!;
    return competencies;
  }

  @override
  Future<Map<String, AcquisitionLevel>> listMaternelleAssessments(
    String schoolId,
    String studentId,
    String academicYearId,
    int term,
  ) async {
    if (error != null) throw error!;
    return assessments;
  }

  @override
  Future<void> setMaternelleAssessments(
    String schoolId,
    String studentId,
    String academicYearId,
    int term,
    Map<String, AcquisitionLevel> levels,
  ) async {
    if (error != null) throw error!;
    assessmentCalls.add({
      'studentId': studentId,
      'academicYearId': academicYearId,
      'term': term,
      'levels': levels,
    });
  }
}