import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../data/student_progress_repository.dart'
    show HomeworkRow, TimetableSlot, formatNote;
import '../data/teacher_repository.dart';
import '../l10n/strings.dart';
import '../state/language_controller.dart';
import '../state/school_selection_controller.dart';
import 'date_field.dart';
import 'language_toggle_button.dart';

class TeacherClassScreen extends StatefulWidget {
  const TeacherClassScreen({super.key, required this.item});

  final TeacherClassSummary item;

  @override
  State<TeacherClassScreen> createState() => _TeacherClassScreenState();
}

class _TeacherClassScreenState extends State<TeacherClassScreen> {
  int _tab = 0;

  // Shared
  List<EnrolledStudent>? _students;
  bool _studentsFailed = false;

  // Absences tab
  String? _attendanceDate;
  final Map<String, String> _marks = {};
  bool _savingAttendance = false;

  // Grades tab
  String? _selectedStudentId;
  final _subjectController = TextEditingController();
  final _valueController = TextEditingController();
  final _coefficientController = TextEditingController(text: '1');
  int _term = 1;
  String? _gradeError;
  bool _savingGrade = false;
  List<ClassGradeRow>? _recentGrades;
  bool _gradesFailed = false;

  // Homework tab
  final _titleController = TextEditingController();
  final _descriptionController = TextEditingController();
  String? _dueDate;
  String? _homeworkError;
  bool _savingHomework = false;
  List<HomeworkRow>? _homework;
  bool _homeworkFailed = false;

  // Timetable tab
  List<TimetableSlot>? _timetable;
  bool _timetableFailed = false;

  TeacherRepository get _repository => context.read<TeacherRepository>();

  String get _schoolId =>
      context.read<SchoolSelectionController>().selected?.id ?? '';

  Strings get _strings => context.read<LanguageController>().strings;

  @override
  void initState() {
    super.initState();
    _loadAll();
  }

  @override
  void dispose() {
    _subjectController.dispose();
    _valueController.dispose();
    _coefficientController.dispose();
    _titleController.dispose();
    _descriptionController.dispose();
    super.dispose();
  }

  Future<void> _loadAll() async {
    setState(() {
      _students = null;
      _studentsFailed = false;
      _recentGrades = null;
      _gradesFailed = false;
      _homework = null;
      _homeworkFailed = false;
      _timetable = null;
      _timetableFailed = false;
    });

    final schoolId = _schoolId;
    final classId = widget.item.id;

    try {
      final students = await _repository.listClassStudents(schoolId, classId);
      if (mounted) setState(() => _students = students);
    } catch (_) {
      if (mounted) setState(() => _studentsFailed = true);
    }

    try {
      final grades = await _repository.listClassGrades(schoolId, classId);
      if (mounted) setState(() => _recentGrades = grades);
    } catch (_) {
      if (mounted) setState(() => _gradesFailed = true);
    }

    try {
      final homework = await _repository.listClassHomework(schoolId, classId);
      if (mounted) setState(() => _homework = homework);
    } catch (_) {
      if (mounted) setState(() => _homeworkFailed = true);
    }

    try {
      final timetable = await _repository.listClassTimetable(schoolId, classId);
      if (mounted) setState(() => _timetable = timetable);
    } catch (_) {
      if (mounted) setState(() => _timetableFailed = true);
    }
  }

  void _showSnack(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message)),
    );
  }

  // ------------------------------------------------------------- absences

  Future<void> _saveAttendance() async {
    final strings = _strings;
    final date = _attendanceDate;
    if (date == null) {
      _showSnack(strings.t(Str.pickDate));
      return;
    }

    setState(() => _savingAttendance = true);
    try {
      await _repository.recordAttendance(
        schoolId: _schoolId,
        classId: widget.item.id,
        academicYearId: widget.item.academicYearId,
        date: date,
        statuses: Map.of(_marks),
      );
      if (!mounted) return;
      _showSnack(strings.t(Str.attendanceSaved));
      setState(() => _marks.clear());
    } catch (_) {
      if (mounted) _showSnack(strings.t(Str.errorGeneric));
    } finally {
      if (mounted) setState(() => _savingAttendance = false);
    }
  }

  Widget _studentMarkRow(EnrolledStudent student, Strings strings) {
    final mark = _marks[student.id];
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      child: Row(
        children: [
          Expanded(child: Text(student.fullName)),
          FilterChip(
            label: Text(strings.t(Str.absent)),
            selected: mark == 'absent',
            onSelected: (selected) => setState(() {
              if (selected) {
                _marks[student.id] = 'absent';
              } else {
                _marks.remove(student.id);
              }
            }),
          ),
          const SizedBox(width: 8),
          FilterChip(
            label: Text(strings.t(Str.justified)),
            selected: mark == 'justified',
            onSelected: (selected) => setState(() {
              if (selected) {
                _marks[student.id] = 'justified';
              } else {
                _marks.remove(student.id);
              }
            }),
          ),
        ],
      ),
    );
  }

  Widget _absencesTab(Strings strings) {
    if (_studentsFailed) {
      return _ErrorBody(strings: strings, onRetry: _loadAll);
    }
    if (_students == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_students!.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            strings.t(Str.noStudents),
            textAlign: TextAlign.center,
          ),
        ),
      );
    }

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
          child: DateField(
            label: strings.t(Str.date),
            value: _attendanceDate,
            onChanged: (value) => setState(() => _attendanceDate = value),
          ),
        ),
        Expanded(
          child: ListView(
            children: [
              for (final student in _students!) _studentMarkRow(student, strings),
              const SizedBox(height: 8),
            ],
          ),
        ),
        SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: FilledButton(
              onPressed: _savingAttendance ? null : _saveAttendance,
              child: Text(
                _savingAttendance
                    ? strings.t(Str.saving)
                    : strings.t(Str.saveAttendance),
              ),
            ),
          ),
        ),
      ],
    );
  }

  // --------------------------------------------------------------- grades

  String _gradeErrorMessage(GradeInputError error, Strings strings) {
    switch (error) {
      case GradeInputError.missingStudent:
      case GradeInputError.missingSubject:
        return strings.t(Str.fieldRequired);
      case GradeInputError.valueOutOfRange:
        return strings.t(Str.gradeInvalidValue);
      case GradeInputError.invalidCoefficient:
        return strings.t(Str.gradeInvalidCoefficient);
      case GradeInputError.invalidTerm:
        return strings.t(Str.errorGeneric);
    }
  }

  Future<void> _saveGrade() async {
    final strings = _strings;
    final value = parseDecimal(_valueController.text);
    final coefficient = parseDecimal(_coefficientController.text);

    final error = validateGradeInput(
      studentId: _selectedStudentId,
      subject: _subjectController.text,
      value: value,
      coefficient: coefficient,
      term: _term,
    );
    if (error != null) {
      setState(() => _gradeError = _gradeErrorMessage(error, strings));
      return;
    }

    setState(() {
      _gradeError = null;
      _savingGrade = true;
    });
    try {
      await _repository.recordGrade(
        schoolId: _schoolId,
        classId: widget.item.id,
        academicYearId: widget.item.academicYearId,
        studentId: _selectedStudentId!,
        subject: _subjectController.text,
        value: value!,
        coefficient: coefficient!,
        term: _term,
      );
      if (!mounted) return;
      _showSnack(strings.t(Str.gradeSaved));
      setState(() {
        _subjectController.clear();
        _valueController.clear();
        _coefficientController.text = '1';
      });
      final grades =
          await _repository.listClassGrades(_schoolId, widget.item.id);
      if (mounted) setState(() => _recentGrades = grades);
    } catch (_) {
      if (mounted) _showSnack(strings.t(Str.errorGeneric));
    } finally {
      if (mounted) setState(() => _savingGrade = false);
    }
  }

  Widget _gradesTab(Strings strings) {
    final students = _students ?? const <EnrolledStudent>[];

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        DropdownButtonFormField<String>(
          initialValue: _selectedStudentId,
          decoration: InputDecoration(labelText: strings.t(Str.studentField)),
          hint: Text(strings.t(Str.select)),
          isExpanded: true,
          items: [
            for (final student in students)
              DropdownMenuItem(value: student.id, child: Text(student.fullName)),
          ],
          onChanged: (value) =>
              setState(() => _selectedStudentId = value),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _subjectController,
          decoration: InputDecoration(labelText: strings.t(Str.gradeSubject)),
        ),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: TextField(
                controller: _valueController,
                keyboardType: const TextInputType.numberWithOptions(
                  decimal: true,
                ),
                decoration: InputDecoration(
                  labelText: strings.t(Str.gradeValue),
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: TextField(
                controller: _coefficientController,
                keyboardType: const TextInputType.numberWithOptions(
                  decimal: true,
                ),
                decoration: InputDecoration(
                  labelText: strings.t(Str.coefficientLabel),
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          children: [
            ChoiceChip(
              label: Text(strings.t(Str.semester1)),
              selected: _term == 1,
              onSelected: (_) => setState(() => _term = 1),
            ),
            ChoiceChip(
              label: Text(strings.t(Str.semester2)),
              selected: _term == 2,
              onSelected: (_) => setState(() => _term = 2),
            ),
          ],
        ),
        if (_gradeError != null) ...[
          const SizedBox(height: 12),
          Text(
            _gradeError!,
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
        ],
        const SizedBox(height: 16),
        FilledButton(
          onPressed: _savingGrade ? null : _saveGrade,
          child: Text(
            _savingGrade ? strings.t(Str.saving) : strings.t(Str.saveGrade),
          ),
        ),
        const Divider(height: 32),
        Text(
          strings.t(Str.recentGrades),
          style: Theme.of(context).textTheme.titleMedium,
        ),
        const SizedBox(height: 8),
        if (_gradesFailed)
          _ErrorBody(strings: strings, onRetry: _loadAll)
        else if (_recentGrades == null)
          const Padding(
            padding: EdgeInsets.all(16),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (_recentGrades!.isEmpty)
          Text(strings.t(Str.noGrades))
        else
          for (final grade in _recentGrades!)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(
                '${grade.studentName} — ${grade.subject} — '
                '${formatNote(grade.value)}/20',
              ),
              subtitle: Text(
                '${strings.t(Str.coefficientLabel)} '
                '${formatNote(grade.coefficient)} · '
                '${grade.term == 1 ? strings.t(Str.semester1) : strings.t(Str.semester2)}',
              ),
            ),
      ],
    );
  }

  // ------------------------------------------------------------- homework

  Future<void> _saveHomework() async {
    final strings = _strings;
    final title = _titleController.text.trim();
    if (title.isEmpty) {
      setState(() => _homeworkError = strings.t(Str.fieldRequired));
      return;
    }

    setState(() {
      _homeworkError = null;
      _savingHomework = true;
    });
    try {
      await _repository.createHomework(
        schoolId: _schoolId,
        classId: widget.item.id,
        academicYearId: widget.item.academicYearId,
        title: title,
        description: _descriptionController.text,
        dueDate: _dueDate,
      );
      if (!mounted) return;
      _showSnack(strings.t(Str.homeworkSaved));
      setState(() {
        _titleController.clear();
        _descriptionController.clear();
        _dueDate = null;
      });
      final homework =
          await _repository.listClassHomework(_schoolId, widget.item.id);
      if (mounted) setState(() => _homework = homework);
    } catch (_) {
      if (mounted) _showSnack(strings.t(Str.errorGeneric));
    } finally {
      if (mounted) setState(() => _savingHomework = false);
    }
  }

  Widget _homeworkTab(Strings strings) {
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(
          strings.t(Str.newHomework),
          style: Theme.of(context).textTheme.titleMedium,
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _titleController,
          decoration: InputDecoration(labelText: strings.t(Str.titleField)),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _descriptionController,
          maxLines: 2,
          decoration:
              InputDecoration(labelText: strings.t(Str.descriptionField)),
        ),
        const SizedBox(height: 12),
        DateField(
          label: strings.t(Str.dueLabel),
          value: _dueDate,
          onChanged: (value) => setState(() => _dueDate = value),
          optional: true,
        ),
        if (_homeworkError != null) ...[
          const SizedBox(height: 12),
          Text(
            _homeworkError!,
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
        ],
        const SizedBox(height: 16),
        FilledButton(
          onPressed: _savingHomework ? null : _saveHomework,
          child: Text(
            _savingHomework
                ? strings.t(Str.saving)
                : strings.t(Str.createHomework),
          ),
        ),
        const Divider(height: 32),
        if (_homeworkFailed)
          _ErrorBody(strings: strings, onRetry: _loadAll)
        else if (_homework == null)
          const Padding(
            padding: EdgeInsets.all(16),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (_homework!.isEmpty)
          Text(strings.t(Str.noHomework))
        else
          for (final homework in _homework!)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(homework.title),
              subtitle: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    homework.dueDate != null
                        ? '${strings.t(Str.dueLabel)} : ${homework.dueDate}'
                        : strings.t(Str.noDueDate),
                  ),
                  if (homework.description != null)
                    Text(homework.description!),
                ],
              ),
            ),
      ],
    );
  }

  // ---------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    final language = context.watch<LanguageController>();
    final strings = language.strings;

    final tabs = [
      strings.t(Str.absencesTitle),
      strings.t(Str.gradesTitle),
      strings.t(Str.homeworkTitle),
      strings.t(Str.timetableTitle),
    ];

    return Scaffold(
      appBar: AppBar(
        title: Text(widget.item.name),
        actions: [LanguageToggleButton(language: language)],
      ),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 640),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                child: Wrap(
                  spacing: 8,
                  children: [
                    for (var index = 0; index < tabs.length; index++)
                      ChoiceChip(
                        label: Text(tabs[index]),
                        selected: _tab == index,
                        onSelected: (_) => setState(() => _tab = index),
                      ),
                  ],
                ),
              ),
              Expanded(child: _tabBody(strings)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _tabBody(Strings strings) {
    switch (_tab) {
      case 0:
        return _absencesTab(strings);
      case 1:
        return _gradesTab(strings);
      case 2:
        return _homeworkTab(strings);
      default:
        return _timetableTab(strings);
    }
  }

  // ------------------------------------------------------------- timetable

  Widget _timetableTab(Strings strings) {
    if (_timetableFailed) {
      return _ErrorBody(strings: strings, onRetry: _loadAll);
    }
    final slots = _timetable;
    if (slots == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (slots.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            strings.t(Str.timetableNoEntries),
            textAlign: TextAlign.center,
          ),
        ),
      );
    }

    final byDay = <int, List<TimetableSlot>>{};
    for (final slot in slots) {
      byDay.putIfAbsent(slot.dayOfWeek, () => []).add(slot);
    }
    final days = byDay.keys.toList()..sort();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        for (final day in days) ...[
          Padding(
            padding: const EdgeInsets.only(top: 8, bottom: 4),
            child: Text(
              strings.dayLabel(day),
              style: Theme.of(context).textTheme.titleSmall,
            ),
          ),
          for (final slot in byDay[day]!)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(
                '${strings.t(Str.timetablePeriod)} ${slot.period} — '
                '${slot.subject}',
              ),
              subtitle: slot.room == null ? null : Text(slot.room!),
            ),
        ],
      ],
    );
  }
}

class _ErrorBody extends StatelessWidget {
  const _ErrorBody({required this.strings, required this.onRetry});

  final Strings strings;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(strings.t(Str.errorGeneric), textAlign: TextAlign.center),
            const SizedBox(height: 16),
            FilledButton(
              onPressed: onRetry,
              child: Text(strings.t(Str.retry)),
            ),
          ],
        ),
      ),
    );
  }
}