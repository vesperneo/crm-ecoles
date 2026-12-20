import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../data/teacher_repository.dart';
import '../l10n/strings.dart';
import '../state/language_controller.dart';
import '../state/school_selection_controller.dart';
import 'language_toggle_button.dart';

class MaternelleAssessmentScreen extends StatefulWidget {
  const MaternelleAssessmentScreen({super.key, required this.item});

  final TeacherClassSummary item;

  @override
  State<MaternelleAssessmentScreen> createState() =>
      _MaternelleAssessmentScreenState();
}

class _MaternelleAssessmentScreenState
    extends State<MaternelleAssessmentScreen> {
  int _term = 1;
  List<EnrolledStudent>? _students;
  List<MaternelleCompetency>? _competencies;
  bool _failed = false;

  String? _selectedStudentId;
  Map<String, AcquisitionLevel>? _levels;
  bool _levelsFailed = false;
  bool _saving = false;

  TeacherRepository get _repository => context.read<TeacherRepository>();

  String get _schoolId =>
      context.read<SchoolSelectionController>().selected?.id ?? '';

  @override
  void initState() {
    super.initState();
    _loadAll();
  }

  Future<void> _loadAll() async {
    setState(() {
      _students = null;
      _competencies = null;
      _levels = null;
      _failed = false;
      _levelsFailed = false;
    });
    final schoolId = _schoolId;
    try {
      final results = await Future.wait([
        _repository.listClassStudents(schoolId, widget.item.id),
        _repository.listMaternelleCompetencies(schoolId),
      ]);
      if (mounted) {
        setState(() {
          _students = results[0] as List<EnrolledStudent>;
          _competencies = results[1] as List<MaternelleCompetency>;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  Future<void> _loadLevels() async {
    final studentId = _selectedStudentId;
    if (studentId == null) return;
    setState(() {
      _levels = null;
      _levelsFailed = false;
    });
    try {
      final levels = await _repository.listMaternelleAssessments(
        _schoolId,
        studentId,
        widget.item.academicYearId,
        _term,
      );
      if (mounted) setState(() => _levels = levels);
    } catch (_) {
      if (mounted) setState(() => _levelsFailed = true);
    }
  }

  void _setTerm(int term) {
    setState(() => _term = term);
    _loadLevels();
  }

  void _selectStudent(String? value) {
    setState(() => _selectedStudentId = value);
    _loadLevels();
  }

  void _setLevel(String competencyId, AcquisitionLevel level) {
    setState(() {
      final levels = Map<String, AcquisitionLevel>.of(_levels ?? {});
      levels[competencyId] = level;
      _levels = levels;
    });
  }

  Future<void> _save() async {
    final studentId = _selectedStudentId;
    final levels = _levels;
    if (studentId == null || levels == null) return;
    final strings = context.read<LanguageController>().strings;
    setState(() => _saving = true);
    try {
      await _repository.setMaternelleAssessments(
        _schoolId,
        studentId,
        widget.item.academicYearId,
        _term,
        levels,
      );
      if (!mounted) return;
      _showSnack(strings.t(Str.maternelleSaved));
    } catch (_) {
      if (mounted) _showSnack(strings.t(Str.errorGeneric));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _showSnack(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message)),
    );
  }

  String _levelLabel(Strings strings, AcquisitionLevel level) {
    switch (level) {
      case AcquisitionLevel.eca:
        return strings.t(Str.levelEca);
      case AcquisitionLevel.a:
        return strings.t(Str.levelA);
      case AcquisitionLevel.na:
        return strings.t(Str.levelNa);
    }
  }

  @override
  Widget build(BuildContext context) {
    final language = context.watch<LanguageController>();
    final strings = language.strings;

    return Scaffold(
      appBar: AppBar(
        title: Text(widget.item.name),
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
      return _ErrorBody(strings: strings, onRetry: _loadAll);
    }
    if (_students == null || _competencies == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_competencies!.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            strings.t(Str.maternelleNoCompetencies),
            textAlign: TextAlign.center,
          ),
        ),
      );
    }

    final domains = <String>[];
    final byDomain = <String, List<MaternelleCompetency>>{};
    for (final competency in _competencies!) {
      if (!byDomain.containsKey(competency.domain)) {
        byDomain[competency.domain] = [];
        domains.add(competency.domain);
      }
      byDomain[competency.domain]!.add(competency);
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Wrap(
                spacing: 8,
                children: [
                  ChoiceChip(
                    label: Text(strings.t(Str.semester1)),
                    selected: _term == 1,
                    onSelected: (_) => _setTerm(1),
                  ),
                  ChoiceChip(
                    label: Text(strings.t(Str.semester2)),
                    selected: _term == 2,
                    onSelected: (_) => _setTerm(2),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: _selectedStudentId,
                decoration:
                    InputDecoration(labelText: strings.t(Str.studentField)),
                hint: Text(strings.t(Str.select)),
                isExpanded: true,
                items: [
                  for (final student in _students!)
                    DropdownMenuItem(
                      value: student.id,
                      child: Text(student.fullName),
                    ),
                ],
                onChanged: _selectStudent,
              ),
            ],
          ),
        ),
        Expanded(
          child: _assessmentList(strings, domains, byDomain),
        ),
        SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: FilledButton(
              onPressed: _selectedStudentId == null || _saving || _levels == null
                  ? null
                  : _save,
              child: Text(
                _saving
                    ? strings.t(Str.saving)
                    : strings.t(Str.maternelleSave),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _assessmentList(
    Strings strings,
    List<String> domains,
    Map<String, List<MaternelleCompetency>> byDomain,
  ) {
    if (_selectedStudentId == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            strings.t(Str.maternelleSelectStudent),
            textAlign: TextAlign.center,
          ),
        ),
      );
    }
    if (_levelsFailed) {
      return _ErrorBody(strings: strings, onRetry: _loadLevels);
    }
    final levels = _levels;
    if (levels == null) {
      return const Center(child: CircularProgressIndicator());
    }

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        for (final domain in domains) ...[
          Padding(
            padding: const EdgeInsets.only(top: 8, bottom: 4),
            child: Text(
              domain,
              style: Theme.of(context).textTheme.titleSmall,
            ),
          ),
          for (final competency in byDomain[domain]!)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    competency.label,
                    style: Theme.of(context).textTheme.bodyMedium,
                  ),
                  const SizedBox(height: 4),
                  Wrap(
                    spacing: 8,
                    children: [
                      for (final level in AcquisitionLevel.values)
                        FilterChip(
                          label: Text(_levelLabel(strings, level)),
                          selected: levels[competency.id] == level,
                          onSelected: (_) => _setLevel(competency.id, level),
                        ),
                    ],
                  ),
                ],
              ),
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