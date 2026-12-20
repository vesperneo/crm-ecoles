import 'package:material_ui/material_ui.dart';

import '../data/school_repository.dart';
import '../l10n/strings.dart';
import '../state/auth_controller.dart';
import '../state/language_controller.dart';
import 'language_toggle_button.dart';

class SchoolPickerScreen extends StatelessWidget {
  const SchoolPickerScreen({
    super.key,
    required this.strings,
    required this.language,
    required this.auth,
    required this.schools,
    required this.onSelect,
  });

  final Strings strings;
  final LanguageController language;
  final AuthController auth;
  final List<SchoolSummary> schools;
  final ValueChanged<SchoolSummary> onSelect;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        title: Text(strings.t(Str.appName)),
        actions: [
          LanguageToggleButton(language: language),
          IconButton(
            icon: const Icon(Icons.logout),
            tooltip: strings.t(Str.homeLogout),
            onPressed: auth.signOut,
          ),
        ],
      ),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 560),
          child: ListView(
            padding: const EdgeInsets.all(24),
            children: [
              Text(
                strings.t(Str.schoolsTitle),
                style: theme.textTheme.headlineSmall,
              ),
              const SizedBox(height: 4),
              Text(
                strings.t(Str.schoolsSubtitle),
                style: theme.textTheme.bodyMedium,
              ),
              const SizedBox(height: 24),
              for (final school in schools) ...[
                Card(
                  child: ListTile(
                    title: Text(school.name),
                    subtitle: Text(
                      school.roles.map(strings.roleLabel).join(' · '),
                    ),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => onSelect(school),
                  ),
                ),
                const SizedBox(height: 8),
              ],
            ],
          ),
        ),
      ),
    );
  }
}