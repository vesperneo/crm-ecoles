import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../data/student_progress_repository.dart';
import '../l10n/strings.dart';
import '../state/language_controller.dart';
import '../state/school_selection_controller.dart';
import 'language_toggle_button.dart';

class StudentProgressScreen extends StatefulWidget {
  const StudentProgressScreen({super.key, required this.student});

  final ChildSummary student;

  @override
  State<StudentProgressScreen> createState() =>
      _StudentProgressScreenState();
}

class _StudentProgressScreenState extends State<StudentProgressScreen> {
  int _tab = 0;
  int _term = 1;

  List<AbsenceRow>? _absences;
  List<GradeRow>? _grades;
  List<HomeworkRow>? _homework;
  List<TimetableSlot>? _timetable;
  String? _yearId;
  bool _failed = false;

  List<BulletinSubject>? _subjects;
  BulletinAbsences? _bulletinAbsences;
  bool _bulletinLoading = false;
  bool _bulletinFailed = false;

  StudentProgressRepository get _repository =>
      context.read<StudentProgressRepository>();

  String get _schoolId =>
      context.read<SchoolSelectionController>().selected?.id ?? '';

  @override
  void initState() {
    super.initState();
    _loadAll();
  }

  Future<void> _loadAll() async {
    setState(() {
      _absences = null;
      _grades = null;
      _homework = null;
      _timetable = null;
      _yearId = null;
      _failed = false;
    });
    try {
      final schoolId = _schoolId;
      final results = await Future.wait([
        _repository.listAbsences(widget.student.id),
        _repository.listGrades(widget.student.id),
        _repository.listHomework(schoolId),
        _repository.currentYearId(schoolId),
        _repository.listStudentTimetable(widget.student.id, schoolId),
      ]);
      if (!mounted) return;
      setState(() {
        _absences = results[0] as List<AbsenceRow>;
        _grades = results[1] as List<GradeRow>;
        _homework = results[2] as List<HomeworkRow>;
        _yearId = results[3] as String?;
        _timetable = results[4] as List<TimetableSlot>;
      });
      if (_yearId != null) {
        await _loadBulletin();
      }
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  Future<void> _loadBulletin() async {
    final yearId = _yearId;
    if (yearId == null) return;
    setState(() {
      _subjects = null;
      _bulletinAbsences = null;
      _bulletinLoading = true;
      _bulletinFailed = false;
    });
    try {
      final results = await Future.wait([
        _repository.bulletinSubjects(widget.student.id, yearId, _term),
        _repository.bulletinAbsences(widget.student.id, yearId),
      ]);
      if (!mounted) return;
      setState(() {
        _subjects = results[0] as List<BulletinSubject>;
        _bulletinAbsences = results[1] as BulletinAbsences;
        _bulletinLoading = false;
      });
    } catch (_) {
      if (mounted) {
        setState(() {
          _bulletinLoading = false;
          _bulletinFailed = true;
        });
      }
    }
  }

  void _selectTerm(int term) {
    if (_term == term) return;
    setState(() => _term = term);
    _loadBulletin();
  }

  @override
  Widget build(BuildContext context) {
    final language = context.watch<LanguageController>();
    final strings = language.strings;

    final tabs = [
      strings.t(Str.absencesTitle),
      strings.t(Str.gradesTitle),
      strings.t(Str.homeworkTitle),
      strings.t(Str.timetableTitle),
      strings.t(Str.bulletinTitle),
    ];

    return Scaffold(
      appBar: AppBar(
        title: Text(widget.student.fullName),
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
              Expanded(child: _tabBody(context, strings)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _tabBody(BuildContext context, Strings strings) {
    if (_failed) {
      return _ErrorBody(strings: strings, onRetry: _loadAll);
    }

    switch (_tab) {
      case 0:
        return _SimpleListBody(
          items: _absences,
          emptyMessage: strings.t(Str.noAbsences),
          itemBuilder: (absence) => _AbsenceTile(
            absence: absence,
            absentLabel: strings.t(Str.absent),
            justifiedLabel: strings.t(Str.justified),
          ),
        );
      case 1:
        return _SimpleListBody(
          items: _grades,
          emptyMessage: strings.t(Str.noGrades),
          itemBuilder: (grade) => _GradeTile(grade: grade, strings: strings),
        );
      case 2:
        return _SimpleListBody(
          items: _homework,
          emptyMessage: strings.t(Str.noHomework),
          itemBuilder: (homework) =>
              _HomeworkTile(homework: homework, strings: strings),
        );
      case 3:
        return _timetableBody(strings);
      default:
        return _bulletinBody(strings);
    }
  }

  Widget _timetableBody(Strings strings) {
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

  Widget _bulletinBody(Strings strings) {
    final yearId = _yearId;
    if (yearId == null && !_failed) {
      // Lists loaded but the school has no current year.
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            strings.t(Str.bulletinNoYear),
            textAlign: TextAlign.center,
          ),
        ),
      );
    }

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
          child: Wrap(
            spacing: 8,
            children: [
              ChoiceChip(
                label: Text(strings.t(Str.semester1)),
                selected: _term == 1,
                onSelected: (_) => _selectTerm(1),
              ),
              ChoiceChip(
                label: Text(strings.t(Str.semester2)),
                selected: _term == 2,
                onSelected: (_) => _selectTerm(2),
              ),
            ],
          ),
        ),
        Expanded(
          child: _bulletinLoading
              ? const Center(child: CircularProgressIndicator())
              : _bulletinFailed
                  ? _ErrorBody(strings: strings, onRetry: _loadBulletin)
                  : _bulletinContent(strings),
        ),
      ],
    );
  }

  Widget _bulletinContent(Strings strings) {
    final subjects = _subjects ?? const [];
    final absences = _bulletinAbsences ??
        const BulletinAbsences(total: 0, justified: 0);
    final overall = overallAverage(subjects);

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(
          strings.t(Str.bulletinSubjects),
          style: Theme.of(context).textTheme.titleMedium,
        ),
        const SizedBox(height: 8),
        if (subjects.isEmpty)
          Text(strings.t(Str.bulletinNoGrades))
        else
          for (final subject in subjects)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(
                '${subject.subject} — ${formatNote(subject.average)}/20',
              ),
              subtitle: Text(
                '${strings.t(Str.coefficientLabel)} '
                '${formatNote(subject.coefficientSum)} · '
                '${subject.gradesCount} ${strings.t(Str.notesWord)}',
              ),
            ),
        if (overall != null) ...[
          const Divider(height: 24),
          Text(
            '${strings.t(Str.bulletinOverall)} : ${formatNote(overall)}',
            style: Theme.of(context).textTheme.titleSmall,
          ),
        ],
        const SizedBox(height: 16),
        Text(
          '${strings.t(Str.bulletinAbsences)} : ${absences.total} '
          '(${strings.t(Str.bulletinJustified)} : ${absences.justified})',
          style: Theme.of(context).textTheme.bodyMedium,
        ),
      ],
    );
  }
}

class _SimpleListBody<T> extends StatelessWidget {
  const _SimpleListBody({
    required this.items,
    required this.emptyMessage,
    required this.itemBuilder,
  });

  final List<T>? items;
  final String emptyMessage;
  final Widget Function(T item) itemBuilder;

  @override
  Widget build(BuildContext context) {
    if (items == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (items!.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(emptyMessage, textAlign: TextAlign.center),
        ),
      );
    }
    return ListView.separated(
      padding: const EdgeInsets.all(16),
      itemCount: items!.length,
      separatorBuilder: (_, _) => const Divider(height: 1),
      itemBuilder: (context, index) => itemBuilder(items![index]),
    );
  }
}

class _AbsenceTile extends StatelessWidget {
  const _AbsenceTile({
    required this.absence,
    required this.absentLabel,
    required this.justifiedLabel,
  });

  final AbsenceRow absence;
  final String absentLabel;
  final String justifiedLabel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isJustified = absence.status == 'justified';

    return ListTile(
      contentPadding: EdgeInsets.zero,
      title: Text(absence.date),
      subtitle: absence.notes == null ? null : Text(absence.notes!),
      trailing: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(
          color: isJustified
              ? theme.colorScheme.surfaceContainerHighest
              : theme.colorScheme.errorContainer,
          borderRadius: BorderRadius.circular(999),
        ),
        child: Text(
          isJustified ? justifiedLabel : absentLabel,
          style: theme.textTheme.labelSmall,
        ),
      ),
    );
  }
}

class _GradeTile extends StatelessWidget {
  const _GradeTile({required this.grade, required this.strings});

  final GradeRow grade;
  final Strings strings;

  @override
  Widget build(BuildContext context) {
    final semester = grade.term == 1
        ? strings.t(Str.semester1)
        : strings.t(Str.semester2);
    return ListTile(
      contentPadding: EdgeInsets.zero,
      title: Text('${grade.subject} — ${formatNote(grade.value)}/20'),
      subtitle: Text(
        '${strings.t(Str.coefficientLabel)} '
        '${formatNote(grade.coefficient)} · $semester',
      ),
    );
  }
}

class _HomeworkTile extends StatelessWidget {
  const _HomeworkTile({required this.homework, required this.strings});

  final HomeworkRow homework;
  final Strings strings;

  @override
  Widget build(BuildContext context) {
    final due = homework.dueDate != null
        ? '${strings.t(Str.dueLabel)} : ${homework.dueDate}'
        : strings.t(Str.noDueDate);
    final klass =
        homework.className == null ? '' : '${homework.className} · ';
    return ListTile(
      contentPadding: EdgeInsets.zero,
      title: Text(homework.title),
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('$klass$due'),
          if (homework.description != null) Text(homework.description!),
        ],
      ),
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