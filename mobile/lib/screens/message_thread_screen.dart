import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../data/messaging_repository.dart';
import '../l10n/strings.dart';
import '../state/language_controller.dart';
import '../state/school_selection_controller.dart';
import 'language_toggle_button.dart';

/// Picks files to attach to the reply; `null` when the user cancels.
typedef AttachmentPicker = Future<List<AttachmentUpload>?> Function();

/// Opens a signed attachment URL; resolves to true on success.
typedef AttachmentOpener = Future<bool> Function(Uri url);

/// Builds the inline preview of an image attachment; defaults to
/// `Image.network` on the signed URL (test seam, lot 28).
typedef AttachmentImageBuilder = Widget Function(BuildContext context, String url);

Future<List<AttachmentUpload>?> pickAttachmentsFromDevice() async {
  final files = await FilePicker.pickFiles(
    type: FileType.custom,
    allowedExtensions: messageAttachmentMimeByExtension.keys.toList(),
  );
  if (files.isEmpty) return null;
  final uploads = <AttachmentUpload>[];
  for (final file in files) {
    final extension = (file.extension ?? '').toLowerCase();
    final mime = messageAttachmentMimeByExtension[extension] ?? '';
    final length = await file.length();
    // Oversized files are not read into memory; a placeholder length lets
    // validateAttachmentUploads report the too-large error.
    final bytes = length != null && length > messageAttachmentMaxSize
        ? Uint8List(messageAttachmentMaxSize + 1)
        : await file.readAsBytes();
    uploads.add(
      AttachmentUpload(fileName: file.name, mimeType: mime, bytes: bytes),
    );
  }
  return uploads;
}

Future<bool> _openExternalUrl(Uri url) =>
    launchUrl(url, mode: LaunchMode.externalApplication);

/// A conversation thread (lot 22): messages oldest first, own messages on the
/// end side, sender labels resolved by the `message_thread_participants` RPC,
/// and a reply composer. Messages are immutable; sending posts a new row and
/// reloads through RLS. Lot 26: messages carry PDF/image attachments (up to
/// 3, 5 MB each) opening a short-lived signed URL. Lot 28: image attachments
/// are shown as inline thumbnails (PDFs stay file chips).
class MessageThreadScreen extends StatefulWidget {
  const MessageThreadScreen({
    super.key,
    required this.thread,
    this.pickAttachments,
    this.openAttachmentUrl,
    this.buildAttachmentImage,
  });

  final MessageThread thread;

  /// Test seams for the platform file picker / URL launcher / image preview.
  final AttachmentPicker? pickAttachments;
  final AttachmentOpener? openAttachmentUrl;
  final AttachmentImageBuilder? buildAttachmentImage;

  @override
  State<MessageThreadScreen> createState() => _MessageThreadScreenState();
}

class _MessageThreadScreenState extends State<MessageThreadScreen> {
  final _replyController = TextEditingController();

  List<MessageItem>? _messages;
  List<MessageAttachment> _attachments = const [];
  List<AttachmentUpload> _pending = const [];
  Map<String, SenderLabel> _labels = const {};
  bool _failed = false;
  bool _sending = false;
  bool _picking = false;
  String? _error;

  MessagingRepository get _repository => context.read<MessagingRepository>();

  String get _schoolId =>
      context.read<SchoolSelectionController>().selected?.id ?? '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _replyController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _messages = null;
      _failed = false;
    });
    try {
      final messages = await _repository.listMessages(widget.thread.id);
      Map<String, SenderLabel> labels = const {};
      try {
        labels = await _repository.senderLabels(widget.thread.id);
      } catch (_) {
        // Labels are cosmetic: the messages stay readable without them.
      }
      List<MessageAttachment> attachments = const [];
      try {
        attachments = await _repository.listAttachments(widget.thread.id);
      } catch (_) {
        // Attachments are secondary: messages stay readable without them.
      }
      await _markRead();
      if (!mounted) return;
      setState(() {
        _messages = messages;
        _labels = labels;
        _attachments = attachments;
      });
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  String? _attachmentError(AttachmentInputError validation, Strings strings) {
    switch (validation) {
      case AttachmentInputError.tooMany:
        return strings.t(Str.messagesAttachmentTooMany);
      case AttachmentInputError.tooLarge:
        return strings.t(Str.messagesAttachmentTooLarge);
      case AttachmentInputError.emptyFile:
      case AttachmentInputError.invalidType:
        return strings.t(Str.messagesAttachmentInvalid);
    }
  }

  Future<void> _attach() async {
    if (_picking || _sending) return;
    final strings = context.read<LanguageController>().strings;
    setState(() {
      _picking = true;
      _error = null;
    });
    try {
      final picked = await (widget.pickAttachments ?? pickAttachmentsFromDevice)();
      if (!mounted) return;
      if (picked == null || picked.isEmpty) return;
      final merged = [..._pending, ...picked];
      final validation = validateAttachmentUploads(merged);
      setState(() {
        if (validation != null) {
          _error = _attachmentError(validation, strings);
        } else {
          _pending = merged;
        }
      });
    } catch (_) {
      if (mounted) {
        setState(() => _error = strings.t(Str.messagesAttachmentInvalid));
      }
    } finally {
      if (mounted) setState(() => _picking = false);
    }
  }

  void _removePending(int index) {
    if (_sending) return;
    setState(() {
      _pending = [..._pending]..removeAt(index);
    });
  }

  Future<void> _openAttachment(MessageAttachment attachment) async {
    final strings = context.read<LanguageController>().strings;
    final url = attachment.url;
    var opened = false;
    if (url != null && url.isNotEmpty) {
      try {
        opened = await (widget.openAttachmentUrl ?? _openExternalUrl)(
          Uri.parse(url),
        );
      } catch (_) {
        opened = false;
      }
    }
    if (!opened && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(strings.t(Str.messagesAttachmentOpenFailed)),
        ),
      );
    }
  }

  Future<void> _markRead() async {
    try {
      await _repository.markThreadRead(widget.thread.id);
    } catch (_) {
      // Best-effort: the conversation stays readable if the receipt fails.
    }
  }

  String _labelFor(MessageItem message, Strings strings) {
    final senderId = message.senderId;
    if (senderId == null) return strings.t(Str.messagesUnknownSender);
    if (senderId == _repository.currentUserId) {
      return strings.t(Str.messagesYou);
    }
    final label = _labels[senderId];
    final fullName = label?.fullName?.trim() ?? '';
    if (fullName.isNotEmpty) return fullName;
    final role = label?.role;
    if (role != null && role.isNotEmpty) return strings.roleLabel(role);
    return strings.t(Str.messagesUnknownSender);
  }

  static String _dateTimeLabel(String value) {
    if (value.length >= 16) {
      return '${value.substring(0, 10)} ${value.substring(11, 16)}';
    }
    return value;
  }

  Future<void> _send() async {
    final strings = context.read<LanguageController>().strings;
    final validation = validateMessageInput(_replyController.text);
    if (validation != null) {
      setState(() {
        _error = strings.t(
          validation == MessageInputError.emptyBody
              ? Str.messagesEmptyBody
              : Str.messagesBodyTooLong,
        );
      });
      return;
    }

    final body = _replyController.text.trim();
    final pending = List<AttachmentUpload>.of(_pending);
    setState(() {
      _error = null;
      _sending = true;
    });
    try {
      await _repository.sendMessage(
        schoolId: _schoolId,
        threadId: widget.thread.id,
        body: body,
        attachments: pending,
      );
      if (!mounted) return;
      _replyController.clear();
      final messages = await _repository.listMessages(widget.thread.id);
      List<MessageAttachment> attachments = const [];
      try {
        attachments = await _repository.listAttachments(widget.thread.id);
      } catch (_) {
        // Keep the previous list if attachments cannot be reloaded.
        attachments = _attachments;
      }
      await _markRead();
      if (mounted) {
        setState(() {
          _messages = messages;
          _attachments = attachments;
          _pending = const [];
        });
      }
    } catch (_) {
      if (mounted) setState(() => _error = strings.t(Str.errorGeneric));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final language = context.watch<LanguageController>();
    final strings = language.strings;
    final theme = Theme.of(context);
    final currentUserId = _repository.currentUserId;

    return Scaffold(
      appBar: AppBar(
        title: Text(widget.thread.subject),
        actions: [LanguageToggleButton(language: language)],
      ),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 640),
          child: Column(
            children: [
              Expanded(child: _messagesBody(strings, theme, currentUserId)),
              _composer(strings, theme),
            ],
          ),
        ),
      ),
    );
  }

  Widget _messagesBody(
    Strings strings,
    ThemeData theme,
    String? currentUserId,
  ) {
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

    final messages = _messages;
    if (messages == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (messages.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            strings.t(Str.messagesThreadEmpty),
            textAlign: TextAlign.center,
          ),
        ),
      );
    }

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (widget.thread.studentName.isNotEmpty) ...[
          Text(widget.thread.studentName, style: theme.textTheme.labelLarge),
          const SizedBox(height: 8),
        ],
        for (final message in messages)
          _MessageBubble(
            body: message.body,
            label: _labelFor(message, strings),
            own: message.senderId != null && message.senderId == currentUserId,
            dateLabel: _dateTimeLabel(message.createdAt),
            attachments: _attachments
                .where((attachment) => attachment.messageId == message.id)
                .toList(),
            onOpenAttachment: _openAttachment,
            buildImage: widget.buildAttachmentImage,
          ),
      ],
    );
  }

  Widget _composer(Strings strings, ThemeData theme) {
    return SafeArea(
      top: false,
      child: Container(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
        decoration: BoxDecoration(
          border: Border(
            top: BorderSide(color: theme.colorScheme.outlineVariant),
          ),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_pending.isNotEmpty) ...[
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  for (var index = 0; index < _pending.length; index += 1)
                    InputChip(
                      avatar: const Icon(Icons.attach_file, size: 16),
                      label: Text(
                        '${sanitizeAttachmentName(_pending[index].fileName)} '
                        '(${formatAttachmentSize(_pending[index].bytes.length)})',
                      ),
                      deleteIcon: const Icon(Icons.close, size: 18),
                      onDeleted: _sending
                          ? null
                          : () => _removePending(index),
                      deleteButtonTooltipMessage: strings.t(
                        Str.messagesAttachmentRemove,
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 8),
            ],
            Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                IconButton(
                  onPressed: _sending || _picking ? null : _attach,
                  tooltip: strings.t(Str.messagesAttach),
                  icon: const Icon(Icons.attach_file),
                ),
                const SizedBox(width: 4),
                Expanded(
                  child: TextField(
                    controller: _replyController,
                    enabled: !_sending,
                    minLines: 1,
                    maxLines: 4,
                    maxLength: messageBodyMaxLength,
                    decoration: InputDecoration(
                      hintText: strings.t(Str.messagesReplyHint),
                      counterText: '',
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                FilledButton(
                  onPressed: _sending ? null : _send,
                  child: Text(strings.t(Str.messagesSend)),
                ),
              ],
            ),
            if (_error != null) ...[
              const SizedBox(height: 6),
              Text(
                _error!,
                style: TextStyle(color: theme.colorScheme.error),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _MessageBubble extends StatelessWidget {
  const _MessageBubble({
    required this.body,
    required this.label,
    required this.own,
    required this.dateLabel,
    required this.attachments,
    required this.onOpenAttachment,
    this.buildImage,
  });

  final String body;
  final String label;
  final bool own;
  final String dateLabel;
  final List<MessageAttachment> attachments;
  final ValueChanged<MessageAttachment> onOpenAttachment;
  final AttachmentImageBuilder? buildImage;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;

    return Align(
      alignment: own
          ? AlignmentDirectional.centerEnd
          : AlignmentDirectional.centerStart,
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        constraints: BoxConstraints(
          maxWidth: MediaQuery.sizeOf(context).width * 0.8,
        ),
        decoration: BoxDecoration(
          color: own ? colors.primaryContainer : colors.surfaceContainerHighest,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Flexible(
                  child: Text(
                    label,
                    style: theme.textTheme.labelSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: own
                          ? colors.onPrimaryContainer
                          : colors.onSurface,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Text(
                  dateLabel,
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: own
                        ? colors.onPrimaryContainer
                        : colors.onSurfaceVariant,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              body,
              style: theme.textTheme.bodyMedium?.copyWith(
                color: own ? colors.onPrimaryContainer : colors.onSurface,
              ),
            ),
            if (attachments.isNotEmpty) ...[
              const SizedBox(height: 6),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  for (final attachment in attachments)
                    if (isImageAttachment(attachment.mimeType) &&
                        (attachment.url ?? '').isNotEmpty)
                      _AttachmentThumbnail(
                        attachment: attachment,
                        own: own,
                        buildImage: buildImage,
                        onTap: () => onOpenAttachment(attachment),
                      )
                    else
                      InkWell(
                        borderRadius: BorderRadius.circular(8),
                        onTap: () => onOpenAttachment(attachment),
                        child: _AttachmentChip(attachment: attachment, own: own),
                      ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// File chip (paperclip, name, size). Visual only: the caller wires the tap.
class _AttachmentChip extends StatelessWidget {
  const _AttachmentChip({required this.attachment, required this.own});

  final MessageAttachment attachment;
  final bool own;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
      decoration: BoxDecoration(
        color: own
            ? colors.onPrimaryContainer.withValues(alpha: 0.10)
            : colors.surface,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(
          color: own
              ? colors.onPrimaryContainer.withValues(alpha: 0.30)
              : colors.outlineVariant,
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(
            Icons.attach_file,
            size: 14,
            color: own ? colors.onPrimaryContainer : colors.onSurface,
          ),
          const SizedBox(width: 4),
          Text(
            '${attachment.fileName} '
            '(${formatAttachmentSize(attachment.sizeBytes)})',
            style: theme.textTheme.labelSmall?.copyWith(
              color: own ? colors.onPrimaryContainer : colors.onSurface,
            ),
          ),
        ],
      ),
    );
  }
}

/// Inline thumbnail for an image attachment (lot 28): loads the short-lived
/// signed URL, opens it on tap and falls back to the file chip when the
/// image cannot be loaded.
class _AttachmentThumbnail extends StatelessWidget {
  const _AttachmentThumbnail({
    required this.attachment,
    required this.own,
    required this.onTap,
    this.buildImage,
  });

  final MessageAttachment attachment;
  final bool own;
  final VoidCallback onTap;
  final AttachmentImageBuilder? buildImage;

  static const double _width = 168;
  static const double _height = 126;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final url = attachment.url!;
    final preview = buildImage != null
        ? buildImage!(context, url)
        : Image.network(
            url,
            width: _width,
            height: _height,
            fit: BoxFit.cover,
            semanticLabel: attachment.fileName,
            loadingBuilder: (context, child, loadingProgress) {
              if (loadingProgress == null) return child;
              return SizedBox(
                width: _width,
                height: _height,
                child: const Center(
                  child: SizedBox(
                    width: 20,
                    height: 20,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
                ),
              );
            },
            // Broken/expired signed URL: the caption below still names the
            // file and tapping opens the link externally.
            errorBuilder: (context, error, stackTrace) => SizedBox(
              width: _width,
              height: _height,
              child: Center(
                child: Icon(
                  Icons.broken_image_outlined,
                  color: own ? colors.onPrimaryContainer : colors.onSurfaceVariant,
                ),
              ),
            ),
          );

    return InkWell(
      borderRadius: BorderRadius.circular(8),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(4),
        decoration: BoxDecoration(
          color: own
              ? colors.onPrimaryContainer.withValues(alpha: 0.10)
              : colors.surface,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(
            color: own
                ? colors.onPrimaryContainer.withValues(alpha: 0.30)
                : colors.outlineVariant,
          ),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(6),
              child: ConstrainedBox(
                constraints: const BoxConstraints(
                  maxWidth: _width,
                  maxHeight: _height,
                ),
                child: preview,
              ),
            ),
            const SizedBox(height: 4),
            SizedBox(
              width: _width,
              child: Text(
                '${attachment.fileName} '
                '(${formatAttachmentSize(attachment.sizeBytes)})',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.labelSmall?.copyWith(
                  color: own ? colors.onPrimaryContainer : colors.onSurface,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
