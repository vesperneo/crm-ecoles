import 'package:material_ui/material_ui.dart';

import '../l10n/strings.dart';
import '../state/language_controller.dart';

/// Toggles FR/AR; the label shows the language it switches TO.
class LanguageToggleButton extends StatelessWidget {
  const LanguageToggleButton({super.key, required this.language});

  final LanguageController language;

  @override
  Widget build(BuildContext context) {
    final strings = language.strings;
    final target = language.language == AppLanguage.fr
        ? strings.t(Str.languageAr)
        : strings.t(Str.languageFr);

    return IconButton(
      icon: const Icon(Icons.translate),
      tooltip: target,
      onPressed: language.toggle,
    );
  }
}