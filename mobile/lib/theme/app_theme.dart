import 'package:material_ui/material_ui.dart';

/// Emerald-700, the web app's primary color — white-label fallback when a
/// school has no `primary_color` configured.
const Color kDefaultPrimary = Color(0xFF047857);

/// Parses a `#RGB` / `#RRGGBB` hex color from `schools.primary_color`.
/// Returns `null` for missing or invalid values (fallback applies).
Color? parseColorHex(String? value) {
  if (value == null) return null;
  var hex = value.trim();
  if (hex.startsWith('#')) {
    hex = hex.substring(1);
  }
  if (hex.length == 3) {
    hex = hex.split('').map((char) => char + char).join();
  }
  if (hex.length != 6) return null;
  final parsed = int.tryParse(hex, radix: 16);
  if (parsed == null) return null;
  return Color(0xFF000000 | parsed);
}

ThemeData buildAppTheme({Color? primaryColor}) {
  final seed = primaryColor ?? kDefaultPrimary;
  return ThemeData(
    colorScheme: ColorScheme.fromSeed(seedColor: seed),
    useMaterial3: true,
    visualDensity: VisualDensity.adaptivePlatformDensity,
  );
}