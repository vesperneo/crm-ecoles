import 'package:crm_ecoles_mobile/theme/app_theme.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('parses hex colors', () {
    expect(parseColorHex('#047857'), const Color(0xFF047857));
    expect(parseColorHex('047857'), const Color(0xFF047857));
    expect(parseColorHex('#0F0'), const Color(0xFF00FF00));
    expect(parseColorHex('  #047857  '), const Color(0xFF047857));
  });

  test('returns null for missing or invalid colors', () {
    expect(parseColorHex(null), isNull);
    expect(parseColorHex(''), isNull);
    expect(parseColorHex('xyz'), isNull);
    expect(parseColorHex('#12345'), isNull);
    expect(parseColorHex('#1234567'), isNull);
    expect(parseColorHex('#GGGGGG'), isNull);
  });

  test('builds a theme with the default or a given primary', () {
    final theme = buildAppTheme();
    expect(theme.colorScheme.primary, isNotNull);
    expect(theme.useMaterial3, isTrue);

    final custom = buildAppTheme(primaryColor: const Color(0xFF112233));
    expect(custom.colorScheme.primary, isNotNull);
  });
}