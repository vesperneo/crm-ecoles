import 'dart:typed_data';

import 'package:supabase_flutter/supabase_flutter.dart';

/// Parent/teacher messaging (lot 22): one thread per student, immutable
/// messages, participants derived by RLS (parent of the student, teacher of
/// one of the student's classes, direction/secretariat).
///
/// Every operation goes through the signed-in user's Supabase client: RLS
/// restricts rows to the participant's threads/messages and only allows
/// select/insert, so no server-side access is needed.
const int messageSubjectMaxLength = 200;
const int messageBodyMaxLength = 2000;

/// Attachments (lot 26): private bucket, 3 files max, 5 MB each, PDF/PNG/
/// JPEG/WEBP only.
const int messageAttachmentMaxCount = 3;
const int messageAttachmentMaxSize = 5000000;
const String messageAttachmentBucket = 'message-attachments';
const Map<String, String> messageAttachmentMimeByExtension = {
  'pdf': 'application/pdf',
  'png': 'image/png',
  'jpg': 'image/jpeg',
  'jpeg': 'image/jpeg',
  'webp': 'image/webp',
};

/// A file picked locally, ready to be uploaded with a message.
class AttachmentUpload {
  const AttachmentUpload({
    required this.fileName,
    required this.mimeType,
    required this.bytes,
  });

  final String fileName;
  final String mimeType;
  final Uint8List bytes;
}

/// A stored attachment of a message, with a short-lived signed URL when it
/// could be minted for the signed-in participant.
class MessageAttachment {
  const MessageAttachment({
    required this.id,
    required this.messageId,
    required this.fileName,
    required this.mimeType,
    required this.sizeBytes,
    this.url,
  });

  final String id;
  final String messageId;
  final String fileName;
  final String mimeType;
  final int sizeBytes;
  final String? url;
}

enum AttachmentInputError { tooMany, emptyFile, invalidType, tooLarge }

/// Keeps only the base name, drops control characters and bounds the length.
String sanitizeAttachmentName(String value) {
  final base = value.split(RegExp(r'[\\/]')).last;
  final cleaned = base.replaceAll(RegExp(r'[\u0000-\u001f\u007f]'), '').trim();
  if (cleaned.isEmpty || cleaned == '.' || cleaned == '..') return '';
  return cleaned.length > 200 ? cleaned.substring(0, 200) : cleaned;
}

/// Pure validation of the files selected for a message; `null` means valid.
AttachmentInputError? validateAttachmentUploads(
  List<AttachmentUpload> attachments,
) {
  if (attachments.length > messageAttachmentMaxCount) {
    return AttachmentInputError.tooMany;
  }
  for (final attachment in attachments) {
    if (sanitizeAttachmentName(attachment.fileName).isEmpty ||
        attachment.bytes.isEmpty) {
      return AttachmentInputError.emptyFile;
    }
    if (!messageAttachmentMimeByExtension.containsValue(attachment.mimeType)) {
      return AttachmentInputError.invalidType;
    }
    if (attachment.bytes.length > messageAttachmentMaxSize) {
      return AttachmentInputError.tooLarge;
    }
  }
  return null;
}

String formatAttachmentSize(int bytes) {
  if (bytes >= 1000000) return '${(bytes / 1000000).toStringAsFixed(1)} Mo';
  if (bytes >= 1000) return '${(bytes / 1000).round()} Ko';
  return '$bytes o';
}

/// Image MIME types eligible for an inline thumbnail (lot 28).
const Set<String> messageAttachmentImageMimeTypes = {
  'image/png',
  'image/jpeg',
  'image/webp',
};

/// True when [mimeType] is an allowed image; PDFs and unknown values are
/// shown as a file chip only. Case-insensitive and tolerates whitespace.
bool isImageAttachment(String mimeType) =>
    messageAttachmentImageMimeTypes.contains(mimeType.trim().toLowerCase());

/// A conversation thread about one student (`message_threads`).
class MessageThread {
  const MessageThread({
    required this.id,
    required this.studentId,
    required this.studentName,
    required this.subject,
    required this.lastMessageAt,
  });

  final String id;
  final String studentId;
  final String studentName;
  final String subject;
  final String lastMessageAt;
}

/// One immutable message in a thread (`messages`).
class MessageItem {
  const MessageItem({
    required this.id,
    required this.senderId,
    required this.body,
    required this.createdAt,
  });

  final String id;
  final String? senderId;
  final String body;
  final String createdAt;
}

/// A student the signed-in user can start a conversation about.
class MessagingStudent {
  const MessagingStudent({
    required this.id,
    required this.firstName,
    required this.lastName,
  });

  final String id;
  final String firstName;
  final String lastName;

  String get fullName => '$lastName $firstName';
}

/// Display label of a sender in a thread, resolved server-side by the
/// `message_thread_participants` RPC: role in the school + guardian full name
/// when the sender is a parent.
class SenderLabel {
  const SenderLabel({required this.userId, this.role, this.fullName});

  final String userId;
  final String? role;
  final String? fullName;
}

enum ThreadInputError {
  missingStudent,
  missingSubject,
  subjectTooLong,
  bodyTooLong,
  attachmentsNeedBody,
}

enum MessageInputError { emptyBody, bodyTooLong }

/// Pure form validation for starting a thread; `null` means valid.
ThreadInputError? validateThreadInput({
  required String? studentId,
  required String subject,
  String? body,
  bool hasAttachments = false,
}) {
  if (studentId == null || studentId.trim().isEmpty) {
    return ThreadInputError.missingStudent;
  }
  final trimmedSubject = subject.trim();
  if (trimmedSubject.isEmpty) return ThreadInputError.missingSubject;
  if (trimmedSubject.length > messageSubjectMaxLength) {
    return ThreadInputError.subjectTooLong;
  }
  final trimmedBody = (body ?? '').trim();
  if (trimmedBody.length > messageBodyMaxLength) {
    return ThreadInputError.bodyTooLong;
  }
  // Same rule as the web/server: attachments must accompany a text message.
  if (hasAttachments && trimmedBody.isEmpty) {
    return ThreadInputError.attachmentsNeedBody;
  }
  return null;
}

/// Pure form validation for a reply; `null` means valid.
MessageInputError? validateMessageInput(String body) {
  final trimmed = body.trim();
  if (trimmed.isEmpty) return MessageInputError.emptyBody;
  if (trimmed.length > messageBodyMaxLength) {
    return MessageInputError.bodyTooLong;
  }
  return null;
}

abstract class MessagingRepository {
  /// Signed-in user id, used to tell own messages apart in a thread.
  String? get currentUserId;

  /// Threads visible to the signed-in user in [schoolId], newest activity
  /// first (RLS: participant threads only).
  Future<List<MessageThread>> listThreads(String schoolId);

  /// One thread by id, or null when it does not exist or the signed-in user
  /// is not a participant (RLS hides it). Lot 25: target of a message
  /// notification tap.
  Future<MessageThread?> getThread(String threadId);

  /// Unread message counts of the signed-in user in [schoolId], keyed by
  /// thread id (RPC `message_thread_unread`; missing means zero).
  Future<Map<String, int>> unreadCounts(String schoolId);

  /// Marks [threadId] as read up to now (RPC `mark_thread_read`; the server
  /// sets the timestamp and rejects non-participants).
  Future<void> markThreadRead(String threadId);

  /// Students the user can start a conversation about: their children for a
  /// parent, the students of their assigned classes for a teacher.
  Future<List<MessagingStudent>> listMessageableStudents({
    required String schoolId,
    required List<String> roles,
  });

  /// Messages of [threadId], oldest first (RLS: participants only).
  Future<List<MessageItem>> listMessages(String threadId);

  /// Attachments of [threadId]'s messages (RLS: participants only) with
  /// short-lived signed URLs.
  Future<List<MessageAttachment>> listAttachments(String threadId);

  /// Sender labels of [threadId] (RPC `message_thread_participants`).
  Future<Map<String, SenderLabel>> senderLabels(String threadId);

  /// Opens a thread about [studentId] with an optional opening message and
  /// optional attachments (which require a non-empty opening message).
  Future<String> startThread({
    required String schoolId,
    required String studentId,
    required String subject,
    String? body,
    List<AttachmentUpload> attachments,
  });

  /// Posts a reply in an existing thread, optionally with attachments
  /// (uploaded to the private bucket then recorded in `message_attachments`).
  Future<void> sendMessage({
    required String schoolId,
    required String threadId,
    required String body,
    List<AttachmentUpload> attachments,
  });
}

class SupabaseMessagingRepository implements MessagingRepository {
  SupabaseMessagingRepository(this._client);

  final SupabaseClient _client;

  @override
  String? get currentUserId => _client.auth.currentSession?.user.id;

  static Map<String, dynamic>? _first(Object? value) {
    if (value is Map<String, dynamic>) return value;
    if (value is List) {
      if (value.isEmpty) return null;
      final first = value.first;
      return first is Map<String, dynamic> ? first : null;
    }
    return null;
  }

  static String _studentName(Object? row) {
    final student = _first(row);
    if (student == null) return '';
    final last = (student['last_name'] as String?) ?? '';
    final first = (student['first_name'] as String?) ?? '';
    return '$last $first'.trim();
  }

  @override
  Future<List<MessageThread>> listThreads(String schoolId) async {
    final rows = await _client
        .from('message_threads')
        .select(
          'id, student_id, subject, last_message_at, '
          'students(first_name, last_name)',
        )
        .eq('school_id', schoolId)
        .order('last_message_at', ascending: false)
        .limit(50);

    return rows
        .map(
          (row) => MessageThread(
            id: (row['id'] as String?) ?? '',
            studentId: (row['student_id'] as String?) ?? '',
            studentName: _studentName(row['students']),
            subject: (row['subject'] as String?) ?? '',
            lastMessageAt: (row['last_message_at'] as String?) ?? '',
          ),
        )
        .toList();
  }

  @override
  Future<MessageThread?> getThread(String threadId) async {
    if (threadId.trim().isEmpty) return null;
    final row = await _client
        .from('message_threads')
        .select(
          'id, student_id, subject, last_message_at, '
          'students(first_name, last_name)',
        )
        .eq('id', threadId)
        .maybeSingle();
    if (row == null) return null;
    return MessageThread(
      id: (row['id'] as String?) ?? '',
      studentId: (row['student_id'] as String?) ?? '',
      studentName: _studentName(row['students']),
      subject: (row['subject'] as String?) ?? '',
      lastMessageAt: (row['last_message_at'] as String?) ?? '',
    );
  }

  static int _intValue(Object? value) {
    if (value is int) return value;
    if (value is num) return value.toInt();
    if (value is String) return int.tryParse(value) ?? 0;
    return 0;
  }

  @override
  Future<Map<String, int>> unreadCounts(String schoolId) async {
    final result = await _client.rpc(
      'message_thread_unread',
      params: {'p_school': schoolId},
    );
    final rows = (result as List? ?? const [])
        .whereType<Map<String, dynamic>>();
    final counts = <String, int>{};
    for (final row in rows) {
      final threadId = row['thread_id'] as String?;
      if (threadId == null) continue;
      final count = _intValue(row['unread_count']);
      if (count > 0) counts[threadId] = count;
    }
    return counts;
  }

  @override
  Future<void> markThreadRead(String threadId) async {
    await _client.rpc('mark_thread_read', params: {'p_thread': threadId});
  }

  @override
  Future<List<MessagingStudent>> listMessageableStudents({
    required String schoolId,
    required List<String> roles,
  }) async {
    final byId = <String, MessagingStudent>{};

    void collect(List<Map<String, dynamic>> rows) {
      for (final row in rows) {
        final student = _first(row['students']);
        if (student == null) continue;
        final id = student['id'] as String?;
        if (id == null) continue;
        byId[id] = MessagingStudent(
          id: id,
          firstName: (student['first_name'] as String?) ?? '',
          lastName: (student['last_name'] as String?) ?? '',
        );
      }
    }

    if (roles.contains('parent')) {
      final rows = await _client
          .from('student_guardians')
          .select('students(id, first_name, last_name)')
          .eq('school_id', schoolId);
      collect(rows);
    }

    if (roles.contains('enseignant')) {
      final userId = currentUserId;
      if (userId != null) {
        final assignments = await _client
            .from('class_teachers')
            .select('class_id')
            .eq('school_id', schoolId)
            .eq('teacher_user_id', userId);
        final classIds = <String>[];
        for (final row in assignments) {
          final classId = row['class_id'] as String?;
          if (classId != null) classIds.add(classId);
        }
        if (classIds.isNotEmpty) {
          final rows = await _client
              .from('enrollments')
              .select('students(id, first_name, last_name)')
              .eq('school_id', schoolId)
              .inFilter('class_id', classIds);
          collect(rows);
        }
      }
    }

    final students = byId.values.toList()
      ..sort(
        (a, b) => '${a.lastName}${a.firstName}'.compareTo(
          '${b.lastName}${b.firstName}',
        ),
      );
    return students;
  }

  @override
  Future<List<MessageItem>> listMessages(String threadId) async {
    final rows = await _client
        .from('messages')
        .select('id, sender_id, body, created_at')
        .eq('thread_id', threadId)
        .order('created_at', ascending: true)
        .limit(200);

    return rows
        .map(
          (row) => MessageItem(
            id: (row['id'] as String?) ?? '',
            senderId: row['sender_id'] as String?,
            body: (row['body'] as String?) ?? '',
            createdAt: (row['created_at'] as String?) ?? '',
          ),
        )
        .toList();
  }

  @override
  Future<List<MessageAttachment>> listAttachments(String threadId) async {
    if (threadId.trim().isEmpty) return const [];
    final rows = await _client
        .from('message_attachments')
        .select(
          'id, message_id, file_name, mime_type, size_bytes, storage_path',
        )
        .eq('thread_id', threadId)
        .order('created_at', ascending: true);

    final attachments = <MessageAttachment>[];
    for (final row in rows) {
      final path = row['storage_path'] as String?;
      String? url;
      if (path != null && path.isNotEmpty) {
        try {
          url = await _client.storage
              .from(messageAttachmentBucket)
              .createSignedUrl(path, 600);
        } catch (_) {
          // A missing link keeps the metadata visible without opening it.
        }
      }
      attachments.add(
        MessageAttachment(
          id: (row['id'] as String?) ?? '',
          messageId: (row['message_id'] as String?) ?? '',
          fileName: (row['file_name'] as String?) ?? '',
          mimeType: (row['mime_type'] as String?) ?? '',
          sizeBytes: _intValue(row['size_bytes']),
          url: url,
        ),
      );
    }
    return attachments;
  }

  @override
  Future<Map<String, SenderLabel>> senderLabels(String threadId) async {
    final result = await _client.rpc(
      'message_thread_participants',
      params: {'p_thread': threadId},
    );
    final rows = (result as List? ?? const [])
        .whereType<Map<String, dynamic>>();
    final labels = <String, SenderLabel>{};
    for (final row in rows) {
      final userId = row['user_id'] as String?;
      if (userId == null) continue;
      labels[userId] = SenderLabel(
        userId: userId,
        role: row['member_role'] as String?,
        fullName: row['full_name'] as String?,
      );
    }
    return labels;
  }

  @override
  Future<String> startThread({
    required String schoolId,
    required String studentId,
    required String subject,
    String? body,
    List<AttachmentUpload> attachments = const [],
  }) async {
    final userId = currentUserId;
    if (userId == null) throw StateError('not_signed_in');
    final trimmedBody = (body ?? '').trim();
    final validation = validateThreadInput(
      studentId: studentId,
      subject: subject,
      body: trimmedBody,
      hasAttachments: attachments.isNotEmpty,
    );
    if (validation != null) throw ArgumentError(validation.name);
    final attachmentError = validateAttachmentUploads(attachments);
    if (attachmentError != null) throw ArgumentError(attachmentError.name);

    final inserted = await _client
        .from('message_threads')
        .insert({
          'school_id': schoolId,
          'student_id': studentId,
          'subject': subject.trim(),
          'created_by': userId,
        })
        .select('id')
        .single();
    final threadId = inserted['id'] as String;

    if (trimmedBody.isNotEmpty) {
      final message = await _client
          .from('messages')
          .insert({
            'school_id': schoolId,
            'thread_id': threadId,
            'sender_id': userId,
            'body': trimmedBody,
          })
          .select('id')
          .single();
      await _storeAttachments(
        schoolId: schoolId,
        threadId: threadId,
        messageId: message['id'] as String,
        userId: userId,
        attachments: attachments,
      );
    }
    return threadId;
  }

  @override
  Future<void> sendMessage({
    required String schoolId,
    required String threadId,
    required String body,
    List<AttachmentUpload> attachments = const [],
  }) async {
    final userId = currentUserId;
    if (userId == null) throw StateError('not_signed_in');
    final validation = validateAttachmentUploads(attachments);
    if (validation != null) {
      throw ArgumentError(validation.name);
    }

    final inserted = await _client
        .from('messages')
        .insert({
          'school_id': schoolId,
          'thread_id': threadId,
          'sender_id': userId,
          'body': body.trim(),
        })
        .select('id')
        .single();
    await _storeAttachments(
      schoolId: schoolId,
      threadId: threadId,
      messageId: inserted['id'] as String,
      userId: userId,
      attachments: attachments,
    );
  }

  /// Uploads every attachment into the private bucket then records its
  /// metadata; used by both thread opening and replies.
  Future<void> _storeAttachments({
    required String schoolId,
    required String threadId,
    required String messageId,
    required String userId,
    required List<AttachmentUpload> attachments,
  }) async {
    for (var index = 0; index < attachments.length; index += 1) {
      final attachment = attachments[index];
      final fileName = sanitizeAttachmentName(attachment.fileName);
      final path = '$schoolId/$threadId/${messageId}_$index';
      await _client.storage
          .from(messageAttachmentBucket)
          .uploadBinary(
            path,
            attachment.bytes,
            fileOptions: FileOptions(
              contentType: attachment.mimeType,
              upsert: false,
            ),
          );
      await _client.from('message_attachments').insert({
        'school_id': schoolId,
        'thread_id': threadId,
        'message_id': messageId,
        'file_name': fileName,
        'mime_type': attachment.mimeType,
        'size_bytes': attachment.bytes.length,
        'storage_path': path,
        'created_by': userId,
      });
    }
  }
}
