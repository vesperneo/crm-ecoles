import 'package:supabase_flutter/supabase_flutter.dart';

/// One notification of the signed-in user (lot 12 schema, read through the
/// `notifications_select_own` / `notifications_update_own` RLS policies).
class NotificationItem {
  const NotificationItem({
    required this.id,
    required this.type,
    required this.title,
    this.body,
    this.payload = const {},
    required this.readAt,
    required this.createdAt,
  });

  final String id;
  final String type;
  final String title;
  final String? body;

  /// Trigger-specific data (`{ thread_id, message_id, student_id }` for
  /// `message_received`, `{ bulletin_id, ... }` for `bulletin_validated`…).
  final Map<String, dynamic> payload;
  final String? readAt;
  final String createdAt;

  bool get isUnread => readAt == null;

  /// Thread id carried by a `message_received` notification (lot 22d payload),
  /// or null for every other type and when the payload has no usable value.
  /// Lot 25: drives the tap → conversation navigation.
  String? get threadId {
    if (type != 'message_received') return null;
    final value = payload['thread_id'];
    if (value is! String) return null;
    final trimmed = value.trim();
    return trimmed.isEmpty ? null : trimmed;
  }

  NotificationItem copyWith({String? readAt}) {
    return NotificationItem(
      id: id,
      type: type,
      title: title,
      body: body,
      payload: payload,
      readAt: readAt ?? this.readAt,
      createdAt: createdAt,
    );
  }
}

/// Read/receipt of the user's own notifications (lot 14).
///
/// Every operation goes through the signed-in user's Supabase client: RLS
/// restricts reads and updates to the user's own rows, so no server-side
/// access is needed.
abstract class NotificationRepository {
  /// The user's notifications in [schoolId], newest first.
  Future<List<NotificationItem>> listNotifications(String schoolId);

  /// Marks one notification as read (no-op server-side when already read).
  Future<void> markRead(String schoolId, String notificationId);

  /// Marks every unread notification of the user as read.
  Future<void> markAllRead(String schoolId);
}

class SupabaseNotificationRepository implements NotificationRepository {
  SupabaseNotificationRepository(this._client);

  final SupabaseClient _client;

  String? get _userId => _client.auth.currentSession?.user.id;

  static String _now() => DateTime.now().toUtc().toIso8601String();

  static Map<String, dynamic> _payload(Object? value) {
    return value is Map<String, dynamic> ? value : const {};
  }

  @override
  Future<List<NotificationItem>> listNotifications(String schoolId) async {
    final userId = _userId;
    if (userId == null) return const [];

    final rows = await _client
        .from('notifications')
        .select('id, type, title, body, payload, read_at, created_at')
        .eq('school_id', schoolId)
        .eq('user_id', userId)
        .order('created_at', ascending: false)
        .limit(50);

    return rows
        .map(
          (row) => NotificationItem(
            id: (row['id'] as String?) ?? '',
            type: (row['type'] as String?) ?? '',
            title: (row['title'] as String?) ?? '',
            body: row['body'] as String?,
            payload: _payload(row['payload']),
            readAt: row['read_at'] as String?,
            createdAt: (row['created_at'] as String?) ?? '',
          ),
        )
        .toList();
  }

  @override
  Future<void> markRead(String schoolId, String notificationId) async {
    final userId = _userId;
    if (userId == null) return;

    await _client
        .from('notifications')
        .update({'read_at': _now()})
        .eq('school_id', schoolId)
        .eq('user_id', userId)
        .eq('id', notificationId);
  }

  @override
  Future<void> markAllRead(String schoolId) async {
    final userId = _userId;
    if (userId == null) return;

    await _client
        .from('notifications')
        .update({'read_at': _now()})
        .eq('school_id', schoolId)
        .eq('user_id', userId)
        .isFilter('read_at', null);
  }
}