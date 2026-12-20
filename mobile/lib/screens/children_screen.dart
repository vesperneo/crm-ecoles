import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../data/student_progress_repository.dart';
import '../l10n/strings.dart';
import '../state/language_controller.dart';
import '../state/school_selection_controller.dart';
import 'language_toggle_button.dart';
import 'student_progress_screen.dart';

class ChildrenScreen extends StatefulWidget {
  const ChildrenScreen({super.key});

  @override
  State<ChildrenScreen> createState() => _ChildrenScreenState();
}

class _ChildrenScreenState extends State<ChildrenScreen> {
  List<ChildSummary>? _children;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _children = null;
      _failed = false;
    });
    try {
      final schoolId =
          context.read<SchoolSelectionController>().selected?.id;
      if (schoolId == null) {
        if (mounted) setState(() => _failed = true);
        return;
      }
      final repository = context.read<StudentProgressRepository>();
      final children = await repository.listChildren(schoolId);
      if (mounted) setState(() => _children = children);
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
        title: Text(strings.t(Str.spaceChildren)),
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

    if (_children == null) {
      return const Center(child: CircularProgressIndicator());
    }

    if (_children!.isEmpty) {
      return Padding(
        padding: const EdgeInsets.all(24),
        child: Text(
          strings.t(Str.noChildren),
          textAlign: TextAlign.center,
          style: theme.textTheme.bodyMedium,
        ),
      );
    }

    return ListView.separated(
      padding: const EdgeInsets.all(16),
      itemCount: _children!.length,
      separatorBuilder: (_, _) => const SizedBox(height: 8),
      itemBuilder: (context, index) {
        final child = _children![index];
        return Card(
          child: ListTile(
            title: Text(child.fullName),
            subtitle: Text(child.level),
            trailing: const Icon(Icons.chevron_right),
            onTap: () {
              Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => StudentProgressScreen(student: child),
                ),
              );
            },
          ),
        );
      },
    );
  }
}