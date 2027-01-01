import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../data/messaging_repository.dart';
import '../l10n/strings.dart';
import '../state/language_controller.dart';
import '../state/school_selection_controller.dart';
import 'message_thread_screen.dart';

/// Starts a conversation about one student (lot 22): pick a messageable
/// student (child of the parent / student of the teacher's classes), a
/// subject and an optional opening message. Pops `true` once created.
/// Lot 27: the opening message can carry attachments (requires a text body).
class NewThreadScreen extends StatefulWidget {
  const NewThreadScreen({super.key, this.pickAttachments});

  /// Test seam for the platform file picker.
  final AttachmentPicker? pickAttachments;

  @override
  State<NewThreadScreen> createState() => _NewThreadScreenState();
}

class _NewThreadScreenState extends State<NewThreadScreen> {
  final _subjectController = TextEditingController();
  final _bodyController = TextEditingController();

  List<MessagingStudent>? _students;
  List<AttachmentUpload> _pending = const [];
  bool _failed = false;
  String? _selectedStudentId;
  String? _error;
  bool _submitting = false;
  bool _picking = false;

  MessagingRepository get _repository => context.read<MessagingRepository>();

  @override
  void initState() {
    super.initState();
    _loadStudents();
  }

  @override
  void dispose() {
    _subjectController.dispose();
    _bodyController.dispose();
    super.dispose();
  }

  Future<void> _loadStudents() async {
    setState(() {
      _students = null;
      _failed = false;
    });
    try {
      final selected = context.read<SchoolSelectionController>().selected;
      if (selected == null) {
        if (mounted) setState(() => _failed = true);
        return;
      }
      final students = await _repository.listMessageableStudents(
        schoolId: selected.id,
        roles: selected.roles,
      );
      if (!mounted) return;
      setState(() => _students = students);
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  String _errorMessage(ThreadInputError error, Strings strings) {
    switch (error) {
      case ThreadInputError.missingStudent:
        return strings.t(Str.messagesMissingStudent);
      case ThreadInputError.missingSubject:
        return strings.t(Str.messagesMissingSubject);
      case ThreadInputError.subjectTooLong:
        return strings.t(Str.messagesSubjectTooLong);
      case ThreadInputError.bodyTooLong:
        return strings.t(Str.messagesBodyTooLong);
      case ThreadInputError.attachmentsNeedBody:
        return strings.t(Str.messagesAttachmentsNeedBody);
    }
  }

  String _attachmentError(AttachmentInputError validation, Strings strings) {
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
    if (_picking || _submitting) return;
    final strings = context.read<LanguageController>().strings;
    setState(() {
      _picking = true;
      _error = null;
    });
    try {
      final picked =
          await (widget.pickAttachments ?? pickAttachmentsFromDevice)();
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
    if (_submitting) return;
    setState(() {
      _pending = [..._pending]..removeAt(index);
    });
  }

  Future<void> _submit() async {
    final strings = context.read<LanguageController>().strings;
    final validation = validateThreadInput(
      studentId: _selectedStudentId,
      subject: _subjectController.text,
      body: _bodyController.text,
      hasAttachments: _pending.isNotEmpty,
    );
    if (validation != null) {
      setState(() => _error = _errorMessage(validation, strings));
      return;
    }

    final schoolId = context.read<SchoolSelectionController>().selected?.id;
    if (schoolId == null) {
      setState(() => _error = strings.t(Str.errorGeneric));
      return;
    }

    setState(() {
      _error = null;
      _submitting = true;
    });
    try {
      await _repository.startThread(
        schoolId: schoolId,
        studentId: _selectedStudentId!,
        subject: _subjectController.text.trim(),
        body: _bodyController.text.trim(),
        attachments: List.of(_pending),
      );
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = strings.t(Str.errorGeneric);
        _submitting = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final language = context.watch<LanguageController>();
    final strings = language.strings;

    return Scaffold(
      appBar: AppBar(title: Text(strings.t(Str.messagesNewTitle))),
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
                onPressed: _loadStudents,
                child: Text(strings.t(Str.retry)),
              ),
            ],
          ),
        ),
      );
    }

    final students = _students;
    if (students == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (students.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            strings.t(Str.messagesNoStudents),
            textAlign: TextAlign.center,
          ),
        ),
      );
    }

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        DropdownButtonFormField<String>(
          initialValue: _selectedStudentId,
          decoration: InputDecoration(
            labelText: strings.t(Str.messagesStudent),
          ),
          hint: Text(strings.t(Str.select)),
          isExpanded: true,
          items: [
            for (final student in students)
              DropdownMenuItem(
                value: student.id,
                child: Text(student.fullName),
              ),
          ],
          onChanged: _submitting
              ? null
              : (value) => setState(() => _selectedStudentId = value),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _subjectController,
          enabled: !_submitting,
          maxLength: messageSubjectMaxLength,
          decoration: InputDecoration(
            labelText: strings.t(Str.messagesSubject),
          ),
        ),
        const SizedBox(height: 4),
        TextField(
          controller: _bodyController,
          enabled: !_submitting,
          minLines: 3,
          maxLines: 6,
          maxLength: messageBodyMaxLength,
          decoration: InputDecoration(
            labelText: strings.t(Str.messagesOpeningBody),
            alignLabelWithHint: true,
          ),
        ),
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
                  onDeleted: _submitting ? null : () => _removePending(index),
                  deleteButtonTooltipMessage: strings.t(
                    Str.messagesAttachmentRemove,
                  ),
                ),
            ],
          ),
          const SizedBox(height: 4),
        ],
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: TextButton.icon(
            onPressed: _submitting || _picking ? null : _attach,
            icon: const Icon(Icons.attach_file),
            label: Text(strings.t(Str.messagesAttach)),
          ),
        ),
        if (_error != null) ...[
          const SizedBox(height: 4),
          Text(
            _error!,
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
        ],
        const SizedBox(height: 12),
        FilledButton(
          onPressed: _submitting ? null : _submit,
          child: Text(
            _submitting
                ? strings.t(Str.messagesStarting)
                : strings.t(Str.messagesStart),
          ),
        ),
      ],
    );
  }
}
