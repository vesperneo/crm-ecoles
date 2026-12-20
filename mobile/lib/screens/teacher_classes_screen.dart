import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../data/teacher_repository.dart';
import '../l10n/strings.dart';
import '../state/language_controller.dart';
import '../state/school_selection_controller.dart';
import 'language_toggle_button.dart';
import 'maternelle_assessment_screen.dart';
import 'teacher_class_screen.dart';

class TeacherClassesScreen extends StatefulWidget {
  const TeacherClassesScreen({super.key});

  @override
  State<TeacherClassesScreen> createState() => _TeacherClassesScreenState();
}

class _TeacherClassesScreenState extends State<TeacherClassesScreen> {
  List<TeacherClassSummary>? _classes;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _classes = null;
      _failed = false;
    });
    try {
      final schoolId =
          context.read<SchoolSelectionController>().selected?.id;
      if (schoolId == null) {
        if (mounted) setState(() => _failed = true);
        return;
      }
      final repository = context.read<TeacherRepository>();
      final classes = await repository.listClasses(schoolId);
      if (mounted) setState(() => _classes = classes);
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final language = context.watch<LanguageController>();
    final strings = language.strings;
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        title: Text(strings.t(Str.teacherClassesTitle)),
        actions: [LanguageToggleButton(language: language)],
      ),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 560),
          child: _body(strings, theme),
        ),
      ),
    );
  }

  Widget _body(Strings strings, ThemeData theme) {
    if (_failed) {
      return Padding(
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
      );
    }

    if (_classes == null) {
      return const Center(child: CircularProgressIndicator());
    }

    if (_classes!.isEmpty) {
      return Padding(
        padding: const EdgeInsets.all(24),
        child: Text(
          strings.t(Str.noClasses),
          textAlign: TextAlign.center,
          style: theme.textTheme.bodyMedium,
        ),
      );
    }

    return ListView.separated(
      padding: const EdgeInsets.all(16),
      itemCount: _classes!.length,
      separatorBuilder: (_, _) => const SizedBox(height: 8),
      itemBuilder: (context, index) {
        final item = _classes![index];
        return Card(
          child: ListTile(
            title: Text(item.name),
            subtitle: Text(
              item.yearLabel == null
                  ? item.level
                  : '${item.level} · ${item.yearLabel}',
            ),
            trailing: const Icon(Icons.chevron_right),
            onTap: () {
              Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => item.cycle == 'maternelle'
                      ? MaternelleAssessmentScreen(item: item)
                      : TeacherClassScreen(item: item),
                ),
              );
            },
          ),
        );
      },
    );
  }
}