import 'package:crm_ecoles_mobile/l10n/strings.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('fr and ar string tables have identical keys', () {
    expect(arStrings.keys.toSet(), frStrings.keys.toSet());
    expect(arStrings.keys.toSet(), Str.values.toSet());
  });

  test('every string is non-empty in both languages', () {
    for (final key in Str.values) {
      expect(frStrings[key], isNotNull, reason: 'fr missing $key');
      expect(arStrings[key], isNotNull, reason: 'ar missing $key');
      expect(frStrings[key]!.trim(), isNotEmpty, reason: 'fr empty $key');
      expect(arStrings[key]!.trim(), isNotEmpty, reason: 'ar empty $key');
    }
  });

  test('arabic is rtl, french is ltr', () {
    expect(const Strings(AppLanguage.ar).isRtl, isTrue);
    expect(const Strings(AppLanguage.fr).isRtl, isFalse);
    expect(const Strings(AppLanguage.ar).locale.languageCode, 'ar');
    expect(const Strings(AppLanguage.fr).locale.languageCode, 'fr');
  });

  test('role labels map the known roles', () {
    const strings = Strings(AppLanguage.fr);
    expect(strings.roleLabel('direction'), 'Direction');
    expect(strings.roleLabel('secretariat'), 'Secrétariat');
    expect(strings.roleLabel('comptable'), 'Comptable');
    expect(strings.roleLabel('enseignant'), 'Enseignant');
    expect(strings.roleLabel('parent'), 'Parent');
    expect(strings.roleLabel('eleve'), 'Élève');
  });

  test('unknown role falls back to the raw value', () {
    expect(const Strings(AppLanguage.fr).roleLabel('inconnu'), 'inconnu');
  });
}