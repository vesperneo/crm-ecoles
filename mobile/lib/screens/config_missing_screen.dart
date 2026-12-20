import 'package:material_ui/material_ui.dart';

import '../l10n/strings.dart';

/// Shown when the app was built without Supabase configuration
/// (`--dart-define-from-file=env.json` missing or incomplete).
class ConfigMissingScreen extends StatelessWidget {
  const ConfigMissingScreen({super.key, required this.strings});

  final Strings strings;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Icon(Icons.error_outline, size: 48),
              const SizedBox(height: 16),
              Text(
                strings.t(Str.configMissingTitle),
                style: Theme.of(context).textTheme.titleLarge,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 8),
              Text(
                strings.t(Str.configMissingBody),
                style: Theme.of(context).textTheme.bodyMedium,
                textAlign: TextAlign.center,
              ),
            ],
          ),
        ),
      ),
    );
  }
}