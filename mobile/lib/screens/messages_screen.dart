import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../data/messaging_repository.dart';
import '../l10n/strings.dart';
import '../state/language_controller.dart';
import '../state/school_selection_controller.dart';
import 'language_toggle_button.dart';
import 'message_thread_screen.dart';
import 'new_thread_screen.dart';

/// Conversations list (lot 22): threads about the user's children/students
/// (RLS: participant threads only), newest activity first. Tapping a thread
/// opens its messages; the button opens a new conversation.
class MessagesScreen extends StatefulWidget {
  const MessagesScreen({super.key});

  @override
  State<MessagesScreen> createState() => _MessagesScreenState();
}

class _MessagesScreenState extends State<MessagesScreen> {
  List<MessageThread>? _threads;
  Map<String, int> _unread = const {};
  bool _failed = false;

  MessagingRepository get _repository => context.read<MessagingRepository>();

  String get _schoolId =>
      context.read<SchoolSelectionController>().selected?.id ?? '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _threads = null;
      _failed = false;
    });
    try {
      final threads = await _repository.listThreads(_schoolId);
      Map<String, int> unread = const {};
      try {
        unread = await _repository.unreadCounts(_schoolId);
      } catch (_) {
        // Unread badges are secondary: the list stays usable without them.
      }
      if (!mounted) return;
      setState(() {
        _threads = threads;
        _unread = unread;
      });
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  Future<void> _openThread(MessageThread thread) async {
    await Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => MessageThreadScreen(thread: thread)),
    );
    if (mounted) _load();
  }

  Future<void> _openNewThread() async {
    final created = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => const NewThreadScreen()),
    );
    if (created == true && mounted) _load();
  }

  static String _dateLabel(String value) {
    return value.length >= 10 ? value.substring(0, 10) : value;
  }

  @override
  Widget build(BuildContext context) {
    final language = context.watch<LanguageController>();
    final strings = language.strings;

    return Scaffold(
      appBar: AppBar(
        title: Text(strings.t(Str.messagesTitle)),
        actions: [LanguageToggleButton(language: language)],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _openNewThread,
        icon: const Icon(Icons.add_comment_outlined),
        label: Text(strings.t(Str.messagesNew)),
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

    final threads = _threads;
    if (threads == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (threads.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            strings.t(Str.messagesEmpty),
            textAlign: TextAlign.center,
          ),
        ),
      );
    }

    return ListView.separated(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 88),
      itemCount: threads.length,
      separatorBuilder: (_, _) => const SizedBox(height: 8),
      itemBuilder: (context, index) {
        final thread = threads[index];
        final unread = _unread[thread.id] ?? 0;
        final theme = Theme.of(context);
        return Card(
          child: ListTile(
            title: Text(
              thread.subject,
              style: unread > 0
                  ? const TextStyle(fontWeight: FontWeight.w700)
                  : null,
            ),
            subtitle: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (thread.studentName.isNotEmpty) Text(thread.studentName),
                Text(_dateLabel(thread.lastMessageAt)),
              ],
            ),
            trailing: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (unread > 0) ...[
                  Semantics(
                    label: '$unread ${strings.t(Str.messagesUnread)}',
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: theme.colorScheme.primaryContainer,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: ExcludeSemantics(
                        child: Text(
                          '$unread',
                          style: theme.textTheme.labelSmall?.copyWith(
                            color: theme.colorScheme.onPrimaryContainer,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 4),
                ],
                const Icon(Icons.chevron_right),
              ],
            ),
            onTap: () => _openThread(thread),
          ),
        );
      },
    );
  }
}
