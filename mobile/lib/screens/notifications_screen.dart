import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../data/messaging_repository.dart';
import '../data/notification_repository.dart';
import '../l10n/strings.dart';
import '../state/language_controller.dart';
import '../state/school_selection_controller.dart';
import 'language_toggle_button.dart';
import 'message_thread_screen.dart';

/// The user's own notifications (lot 14): announcements, validated
/// bulletins, recorded payments. Read through RLS (`notifications_select_own`);
/// tapping an unread item marks it as read. Lot 25: a `message_received`
/// notification carrying a thread id also opens that conversation.
class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  List<NotificationItem>? _items;
  bool _failed = false;

  NotificationRepository get _repository =>
      context.read<NotificationRepository>();

  String get _schoolId =>
      context.read<SchoolSelectionController>().selected?.id ?? '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _items = null;
      _failed = false;
    });
    try {
      final items = await _repository.listNotifications(_schoolId);
      if (!mounted) return;
      setState(() => _items = items);
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  Future<void> _markRead(NotificationItem item) async {
    if (!item.isUnread) return;
    try {
      await _repository.markRead(_schoolId, item.id);
      await _load();
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  /// Tap behaviour (lot 25): a `message_received` notification carrying a
  /// thread id is marked read (best-effort) and opens its conversation; other
  /// notifications keep the mark-as-read-only behaviour. A thread hidden by
  /// RLS (or deleted) shows a notice and reloads the list.
  Future<void> _open(NotificationItem item) async {
    final threadId = item.threadId;
    if (threadId == null) {
      await _markRead(item);
      return;
    }

    if (item.isUnread) {
      try {
        await _repository.markRead(_schoolId, item.id);
      } catch (_) {
        // Best-effort receipt: the conversation still opens.
      }
    }
    if (!mounted) return;

    MessageThread? thread;
    try {
      thread = await context.read<MessagingRepository>().getThread(threadId);
    } catch (_) {
      thread = null;
    }
    if (!mounted) return;

    final resolved = thread;
    if (resolved == null) {
      final strings = context.read<LanguageController>().strings;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(strings.t(Str.messagesThreadUnavailable))),
      );
      _load();
      return;
    }

    await Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => MessageThreadScreen(thread: resolved)),
    );
    if (mounted) _load();
  }

  Future<void> _markAllRead() async {
    try {
      await _repository.markAllRead(_schoolId);
      await _load();
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  String _typeLabel(Strings strings, String type) {
    switch (type) {
      case 'announcement':
        return strings.t(Str.typeAnnouncement);
      case 'bulletin_validated':
        return strings.t(Str.typeBulletinValidated);
      case 'payment_recorded':
        return strings.t(Str.typePaymentRecorded);
      case 'message_received':
        return strings.t(Str.typeMessageReceived);
      default:
        return type;
    }
  }

  static String _dateLabel(String createdAt) {
    return createdAt.length >= 10 ? createdAt.substring(0, 10) : createdAt;
  }

  @override
  Widget build(BuildContext context) {
    final language = context.watch<LanguageController>();
    final strings = language.strings;

    return Scaffold(
      appBar: AppBar(
        title: Text(strings.t(Str.notificationsTitle)),
        actions: [LanguageToggleButton(language: language)],
      ),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 640),
          child: _body(strings),
        ),
      ),
    );
  }

  Widget _body(Strings strings) {
    if (_failed) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(strings.t(Str.errorGeneric), textAlign: TextAlign.center),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: _load,
                child: Text(strings.t(Str.retry)),
              ),
            ],
          ),
        ),
      );
    }

    final items = _items;
    if (items == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (items.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            strings.t(Str.notificationsEmpty),
            textAlign: TextAlign.center,
          ),
        ),
      );
    }

    final unreadCount = items.where((item) => item.isUnread).length;

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (unreadCount > 0) ...[
          Text(
            strings.t(Str.notificationsTapHint),
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: 4),
          Align(
            alignment: AlignmentDirectional.centerEnd,
            child: TextButton(
              onPressed: _markAllRead,
              child: Text(strings.t(Str.notificationsMarkAll)),
            ),
          ),
        ],
        for (final item in items)
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(
              item.title,
              style: item.isUnread
                  ? Theme.of(context).textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      )
                  : Theme.of(context).textTheme.titleSmall,
            ),
            subtitle: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (item.body != null && item.body!.isNotEmpty) Text(item.body!),
                Text(
                  '${_typeLabel(strings, item.type)} · '
                  '${_dateLabel(item.createdAt)}',
                ),
              ],
            ),
            trailing: item.isUnread || item.threadId != null
                ? Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (item.isUnread)
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: Theme.of(
                              context,
                            ).colorScheme.primaryContainer,
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            strings.t(Str.notificationsUnread),
                            style: Theme.of(context).textTheme.labelSmall,
                          ),
                        ),
                      if (item.threadId != null) ...[
                        if (item.isUnread) const SizedBox(width: 4),
                        const Icon(Icons.chevron_right),
                      ],
                    ],
                  )
                : null,
            onTap: () => _open(item),
          ),
      ],
    );
  }
}