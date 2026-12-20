/// Supabase connection settings.
///
/// Values are injected at build time with dart-define:
/// `flutter run/build --dart-define-from-file=env.json`
/// (see `env.example.json`; `env.json` is not tracked by git).
///
/// The publishable key is a public value by design: every query stays
/// protected by Row Level Security.
class SupabaseConfig {
  const SupabaseConfig._();

  static const String url = String.fromEnvironment('SUPABASE_URL');

  static const String publishableKey = String.fromEnvironment(
    'SUPABASE_PUBLISHABLE_KEY',
  );

  static bool get isConfigured =>
      url.isNotEmpty && publishableKey.isNotEmpty;
}